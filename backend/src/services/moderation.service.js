// [Backend · service] Admin xử lý báo cáo vi phạm (UC38): đổi trạng thái nội dung, ghi ADMIN_AUDIT_LOGS, báo người báo cáo và tác giả
// Gọi từ moderation.controller.js
import mongoose from 'mongoose';
import { AppError } from '../common/utils/AppError.js';
import { assertRole } from '../common/utils/assertRole.js';
import { ENUMS } from '../models/enums.js';
import { ContentReport } from '../models/ContentReport.js';
import { AdminAuditLog } from '../models/AdminAuditLog.js';
import { User } from '../models/User.js';
import { TutorPost } from '../models/TutorPost.js';
import { ParentRequest } from '../models/ParentRequest.js';
import { Review } from '../models/Review.js';
import { Message } from '../models/Message.js';
import { Notification } from '../models/Notification.js';

// Nhãn tiếng Việt hiển thị cho người dùng (cùng cách gọi với frontend components/moderation/moderationLabels.js)
const ACTION_LABELS = {
  NONE: 'Bỏ qua báo cáo',
  CONTENT_HIDDEN: 'Tạm ẩn nội dung',
  CONTENT_REMOVED: 'Gỡ bỏ nội dung',
  WARNING_SENT: 'Gửi cảnh cáo',
  USER_BANNED: 'Khóa tài khoản',
};

const TARGET_TYPE_LABELS = {
  POST: 'bài đăng gia sư',
  REQUEST: 'yêu cầu tìm gia sư',
  REVIEW: 'đánh giá',
  MESSAGE: 'tin nhắn',
  USER: 'tài khoản',
  CLASSROOM: 'lớp học',
};

const REPORT_STATUS_LABELS = {
  RESOLVED: 'đã xử lý',
  DISMISSED: 'đã bỏ qua',
};

/**
 * Đổi mã (hành động, loại nội dung, trạng thái báo cáo) sang chữ tiếng Việt cho câu thông báo
 * @param {Object<string, string>} labels - bảng nhãn, ví dụ ACTION_LABELS
 * @param {string} value - mã cần đổi
 * @returns {string} nhãn tiếng Việt, không có nhãn thì trả lại mã gốc
 */
const getLabel = (labels, value) => {
  if (labels[value]) {
    return labels[value];
  }
  return value;
};

/**
 * Lấy bản xem trước nội dung bị báo cáo (bài đăng gia sư hoặc yêu cầu tìm gia sư) để Admin xem và để biết tác giả cần báo
 * @param {Object} report - bản ghi CONTENT_REPORTS { target_type, target_id }
 * @returns {Promise<Object|null>} { title, content, author_id, ... }; nội dung không còn hoặc id sai thì null
 */
const loadTargetPreview = async (report) => {
  if (!report.target_id || !mongoose.isValidObjectId(report.target_id)) {
    return null;
  }

  if (report.target_type === ENUMS.ContentReportsTargetType.POST) {
    const post = await TutorPost.findById(report.target_id)
      .populate({
        path: 'profile_id',
        populate: { path: 'user_id', select: 'full_name email role' },
      })
      .lean();
    if (!post) return null;
    const owner = post.profile_id?.user_id;
    return {
      title: `Bài đăng môn ${post.subject_name || ''}`,
      content: post.description || '',
      author_name: owner?.full_name || 'Gia sư TuConnector',
      author_role: owner?.role || 'TUTOR',
      author_id: owner?._id ? String(owner._id) : null,
      status: post.status,
    };
  }

  if (report.target_type === ENUMS.ContentReportsTargetType.REQUEST) {
    const req = await ParentRequest.findById(report.target_id)
      .populate({ path: 'parent_user_id', select: 'full_name email role' })
      .lean();
    if (!req) return null;
    return {
      title: req.title || 'Yêu cầu tìm gia sư',
      content: req.description || '',
      author_name: req.parent_user_id?.full_name || 'Phụ huynh',
      author_role: 'PARENT',
      author_id: req.parent_user_id?._id ? String(req.parent_user_id._id) : null,
      status: req.status,
    };
  }

  if (report.target_type === ENUMS.ContentReportsTargetType.REVIEW) {
    const review = await Review.findById(report.target_id)
      .populate({ path: 'parent_user_id', select: 'full_name email role' })
      .lean();
    if (!review) return null;
    return {
      title: `Đánh giá ${review.rating || 5} sao`,
      content: review.comment || '',
      author_name: review.parent_user_id?.full_name || 'Phụ huynh',
      author_role: 'PARENT',
      author_id: review.parent_user_id?._id ? String(review.parent_user_id._id) : null,
      status: review.status,
    };
  }

  if (report.target_type === ENUMS.ContentReportsTargetType.MESSAGE) {
    const msg = await Message.findById(report.target_id)
      .populate({ path: 'sender_user_id', select: 'full_name email role' })
      .lean();
    if (!msg) return null;
    return {
      title: 'Tin nhắn hội thoại',
      content: msg.content || '',
      author_name: msg.sender_user_id?.full_name || 'Người dùng',
      author_role: msg.sender_user_id?.role || 'USER',
      author_id: msg.sender_user_id?._id ? String(msg.sender_user_id._id) : null,
    };
  }

  if (report.target_type === ENUMS.ContentReportsTargetType.USER) {
    const targetUser = await User.findById(report.target_id)
      .select('full_name email role account_status')
      .lean();
    if (!targetUser) return null;
    return {
      title: `Tài khoản: ${targetUser.full_name}`,
      content: `Email: ${targetUser.email} — Trạng thái: ${targetUser.account_status}`,
      author_name: targetUser.full_name,
      author_role: targetUser.role,
      author_id: String(targetUser._id),
    };
  }

  return null;
};

/**
 * Lấy danh sách báo cáo vi phạm cho Admin (UC38/UC40)
 * Màn hình: Kiểm duyệt của Admin (/admin/moderation) khi mở trang và khi lọc trạng thái — API GET /api/moderation/v1 (UC38)
 * @param {Object} adminUser - req.user { id, role }
 * @param {Object} filter - { status?, severity?, target_type? }
 * @returns {Promise<{ summary: Object, reports: Object[] }>}
 */
export const getReports = async (adminUser, filter = {}) => {
  assertRole(adminUser, ENUMS.UserRole.ADMIN);

  const query = {};
  if (filter.status && filter.status !== 'ALL') {
    query.status = filter.status;
  }
  if (filter.severity && filter.severity !== 'ALL') {
    query.severity = filter.severity;
  }
  if (filter.target_type && filter.target_type !== 'ALL') {
    query.target_type = filter.target_type;
  }

  const [reports, allReports] = await Promise.all([
    ContentReport.find(query)
      .populate('reporter_user_id', 'full_name email role avatar_url')
      .populate('resolved_by_admin_id', 'full_name email')
      .sort({ created_at: -1 })
      .lean(),
    ContentReport.find({}).select('status severity').lean(),
  ]);

  const enrichedReports = await Promise.all(
    reports.map(async (report) => {
      const targetPreview = await loadTargetPreview(report);
      return {
        ...report,
        target_preview: targetPreview,
      };
    })
  );

  const total = allReports.length;
  const pendingCount = allReports.filter((r) => r.status === 'PENDING').length;
  const criticalCount = allReports.filter(
    (r) => r.severity === 'CRITICAL' && r.status === 'PENDING'
  ).length;
  const resolvedCount = allReports.filter((r) => r.status === 'RESOLVED').length;

  return {
    summary: {
      total,
      pendingCount,
      criticalCount,
      resolvedCount,
    },
    reports: enrichedReports,
  };
};

/**
 * Lấy chi tiết một báo cáo vi phạm
 * API GET /api/moderation/v1/:reportId (UC38). Hiện chưa màn hình nào gọi: màn /admin/moderation lấy đủ thông tin từ danh sách
 * @param {Object} adminUser - req.user { id, role }
 * @param {string} reportId
 * @returns {Promise<Object>}
 */
export const getReportDetails = async (adminUser, reportId) => {
  assertRole(adminUser, ENUMS.UserRole.ADMIN);

  if (!mongoose.isValidObjectId(reportId)) {
    throw new AppError('Không tìm thấy báo cáo vi phạm.', 404);
  }

  const report = await ContentReport.findById(reportId)
    .populate('reporter_user_id', 'full_name email role avatar_url')
    .populate('resolved_by_admin_id', 'full_name email')
    .lean();

  if (!report) {
    throw new AppError('Không tìm thấy báo cáo vi phạm.', 404);
  }

  const targetPreview = await loadTargetPreview(report);
  return {
    ...report,
    target_preview: targetPreview,
  };
};

/**
 * Xử lý báo cáo vi phạm kèm ghi chú kiểm duyệt theo quy tắc BR-20 (UC38/UC40)
 * Màn hình: Kiểm duyệt của Admin (/admin/moderation), nút "Xử lý báo cáo" → "Xác nhận xử lý" — API POST /api/moderation/v1/:reportId/resolve (UC38)
 * @param {Object} adminUser - req.user { id, role }
 * @param {string} reportId
 * @param {Object} payload - { action, admin_note, ban_user_id? }
 * @returns {Promise<{ report: Object, message: string }>}
 */
export const resolveReport = async (adminUser, reportId, payload) => {
  assertRole(adminUser, ENUMS.UserRole.ADMIN);

  if (!mongoose.isValidObjectId(reportId)) {
    throw new AppError('Không tìm thấy báo cáo vi phạm.', 404);
  }

  const { action, admin_note, ban_user_id } = payload;
  const existingReport = await ContentReport.findById(reportId).lean();
  if (!existingReport) {
    throw new AppError('Không tìm thấy báo cáo vi phạm.', 404);
  }

  // UC38 Exception E1: Item already handled
  if (
    existingReport.status === ENUMS.ContentReportsStatus.RESOLVED ||
    existingReport.status === ENUMS.ContentReportsStatus.DISMISSED
  ) {
    throw new AppError(
      `Báo cáo vi phạm này đã được xử lý trước đó (trạng thái: ${getLabel(REPORT_STATUS_LABELS, existingReport.status)}).`,
      409
    );
  }

  const targetPreview = await loadTargetPreview(existingReport);
  const finalStatus =
    action === ENUMS.ContentReportsActionTaken.NONE
      ? ENUMS.ContentReportsStatus.DISMISSED
      : ENUMS.ContentReportsStatus.RESOLVED;

  // Cập nhật trạng thái nội dung bị báo cáo theo SDS 9.2 (APPROVE/NONE khôi phục, HIDE/REMOVE ẩn hoặc gỡ bỏ)
  if (
    existingReport.target_id &&
    mongoose.isValidObjectId(existingReport.target_id)
  ) {
    if (existingReport.target_type === ENUMS.ContentReportsTargetType.POST) {
      if (action === ENUMS.ContentReportsActionTaken.NONE) {
        await TutorPost.findByIdAndUpdate(existingReport.target_id, {
          status: ENUMS.TutorPostsStatus.PUBLISHED,
        });
      } else if (action === ENUMS.ContentReportsActionTaken.CONTENT_HIDDEN) {
        await TutorPost.findByIdAndUpdate(existingReport.target_id, {
          status: ENUMS.TutorPostsStatus.HIDDEN,
        });
      } else if (action === ENUMS.ContentReportsActionTaken.CONTENT_REMOVED) {
        await TutorPost.findByIdAndUpdate(existingReport.target_id, {
          status: ENUMS.TutorPostsStatus.DELETED,
        });
      }
    } else if (existingReport.target_type === ENUMS.ContentReportsTargetType.REQUEST) {
      if (action === ENUMS.ContentReportsActionTaken.NONE) {
        await ParentRequest.findByIdAndUpdate(existingReport.target_id, {
          status: ENUMS.ParentRequestsStatus.OPEN,
        });
      } else if (
        action === ENUMS.ContentReportsActionTaken.CONTENT_HIDDEN ||
        action === ENUMS.ContentReportsActionTaken.CONTENT_REMOVED
      ) {
        await ParentRequest.findByIdAndUpdate(existingReport.target_id, {
          status: ENUMS.ParentRequestsStatus.CANCELLED,
        });
      }
    } else if (existingReport.target_type === ENUMS.ContentReportsTargetType.REVIEW) {
      if (action === ENUMS.ContentReportsActionTaken.NONE) {
        await Review.findByIdAndUpdate(existingReport.target_id, {
          status: ENUMS.ReviewsStatus.APPROVED,
        });
      } else if (
        action === ENUMS.ContentReportsActionTaken.CONTENT_HIDDEN ||
        action === ENUMS.ContentReportsActionTaken.CONTENT_REMOVED
      ) {
        await Review.findByIdAndUpdate(existingReport.target_id, {
          status: ENUMS.ReviewsStatus.REJECTED,
        });
      }
    } else if (existingReport.target_type === ENUMS.ContentReportsTargetType.MESSAGE) {
      if (action === ENUMS.ContentReportsActionTaken.CONTENT_REMOVED) {
        await Message.deleteOne({ _id: existingReport.target_id });
      }
    }
  }

  let targetUserId = targetPreview?.author_id || existingReport.reporter_user_id || null;
  const effectiveBanUserId = ban_user_id || targetPreview?.author_id;
  if (
    action === ENUMS.ContentReportsActionTaken.USER_BANNED &&
    effectiveBanUserId &&
    mongoose.isValidObjectId(effectiveBanUserId)
  ) {
    await User.findByIdAndUpdate(effectiveBanUserId, {
      account_status: ENUMS.UserAccountStatus.BANNED,
    });
    targetUserId = effectiveBanUserId;
  }

  const updatedReport = await ContentReport.findByIdAndUpdate(
    reportId,
    {
      status: finalStatus,
      action_taken: action,
      admin_note: admin_note.trim(),
      resolved_by_admin_id: adminUser.id,
      resolved_at: new Date(),
    },
    { new: true }
  )
    .populate('reporter_user_id', 'full_name email role avatar_url')
    .populate('resolved_by_admin_id', 'full_name email')
    .lean();

  let auditAction = ENUMS.AdminAuditLogsAction.MODERATE_CONTENT;
  if (action === ENUMS.ContentReportsActionTaken.USER_BANNED) {
    auditAction = ENUMS.AdminAuditLogsAction.LOCK_USER;
  } else if (action === ENUMS.ContentReportsActionTaken.WARNING_SENT) {
    auditAction = ENUMS.AdminAuditLogsAction.WARN_USER;
  }

  await AdminAuditLog.create({
    admin_user_id: adminUser.id,
    target_user_id:
      targetUserId && mongoose.isValidObjectId(targetUserId) ? targetUserId : null,
    action: auditAction,
    reason: admin_note.trim(),
    details_json: {
      reportId: String(existingReport._id),
      target_type: existingReport.target_type,
      target_id: existingReport.target_id ? String(existingReport.target_id) : null,
      action_taken: action,
    },
    ip_address: '127.0.0.1',
  });

  const actionLabel = getLabel(ACTION_LABELS, action);
  const targetTypeLabel = getLabel(TARGET_TYPE_LABELS, existingReport.target_type);

  if (existingReport.reporter_user_id) {
    await Notification.create({
      recipient_user_id: existingReport.reporter_user_id,
      category: ENUMS.NotificationsCategory.SYSTEM,
      title: 'Cập nhật kết quả xử lý báo cáo vi phạm',
      body: `Báo cáo của bạn về ${targetTypeLabel} đã được Admin xử lý với quyết định: ${actionLabel}. Ghi chú: ${admin_note.trim()}`,
      target_type: null,
      target_id: null,
      is_read: false,
      delivery_logs: [
        {
          recipient_user_id: existingReport.reporter_user_id,
          channel: ENUMS.NotificationDeliveryLogsChannel.IN_APP,
          status: ENUMS.NotificationDeliveryLogsStatus.SENT,
          dispatched_at: new Date(),
        },
      ],
    });
  }

  // SDS 9.2: Thông báo cho tác giả của nội dung bị báo cáo (nếu có và khác người báo cáo)
  if (
    targetPreview?.author_id &&
    mongoose.isValidObjectId(targetPreview.author_id) &&
    String(targetPreview.author_id) !== String(existingReport.reporter_user_id)
  ) {
    await Notification.create({
      recipient_user_id: targetPreview.author_id,
      category: ENUMS.NotificationsCategory.SYSTEM,
      title: 'Thông báo kiểm duyệt nội dung từ Quản trị viên',
      body: `Nội dung ${targetTypeLabel} của bạn đã được Admin kiểm duyệt với quyết định: ${actionLabel}. Lý do: ${admin_note.trim()}`,
      target_type: null,
      target_id: null,
      is_read: false,
      delivery_logs: [
        {
          recipient_user_id: targetPreview.author_id,
          channel: ENUMS.NotificationDeliveryLogsChannel.IN_APP,
          status: ENUMS.NotificationDeliveryLogsStatus.SENT,
          dispatched_at: new Date(),
        },
      ],
    });
  }

  return {
    report: {
      ...updatedReport,
      target_preview: targetPreview,
    },
    message: `Đã xử lý báo cáo thành công với hành động: ${actionLabel}.`,
  };
};

/**
 * Lấy danh sách nhật ký kiểm duyệt của Admin (BR-20)
 * Màn hình: Nhật ký kiểm duyệt (/admin/audit-logs) — API GET /api/moderation/v1/audit-logs (UC38, BR-20)
 * @param {Object} adminUser - req.user { id, role }
 * @returns {Promise<Object[]>}
 */
export const getAuditLogs = async (adminUser) => {
  assertRole(adminUser, ENUMS.UserRole.ADMIN);

  return AdminAuditLog.find({})
    .populate('admin_user_id', 'full_name email')
    .populate('target_user_id', 'full_name email role account_status')
    .sort({ created_at: -1 })
    .limit(30)
    .lean();
};
