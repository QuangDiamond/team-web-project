// [Frontend · component] Thẻ một đơn ứng tuyển, nằm trong màn Chi tiết yêu cầu của phụ huynh — /parent/requests/:id (UC13)
// Nút Tiếp tục / Bỏ qua do ApplicationsSection.jsx truyền vào
import { useState } from 'react';
import OpenChatLink from '../common/OpenChatLink';
import PriorityBadge from '../common/PriorityBadge';
import { APPLICATION_STATUS, getStatusBadge } from '../../constants/requestLabels';
import { formatDate } from '../../utils/dateFormat';
import { getInitials } from '../../utils/getInitials';

// Hiện điểm đánh giá trung bình của gia sư, chưa có đánh giá thì ghi rõ
function RatingText({ rating }) {
  if (rating === null || rating === undefined) {
    return <span>Chưa có đánh giá</span>;
  }
  return <span>★ {Number(rating).toFixed(1)}</span>;
}

/*
 * Một đơn ứng tuyển phụ huynh nhận được (Figma: Applications review).
 * onContinue / onSkip(application) trả về Promise; chỉ hiện nút khi đơn đang PENDING.
 * onViewDetails(application) mở chi tiết đơn (có liên kết tới hồ sơ gia sư).
 */
export default function ReceivedApplicationCard({ application, onContinue, onSkip, onViewDetails }) {
  const [busyAction, setBusyAction] = useState('');
  const badge = getStatusBadge(APPLICATION_STATUS, application.status);
  const tutor = application.tutor;

  let tutorName = "Gia sư";
  let headline = '';
  let avatarText = 'GS';
  if (tutor) {
    tutorName = tutor.full_name;
    headline = tutor.headline || '';
    avatarText = getInitials(tutor.full_name);
  }

  // Chạy thao tác Tiếp tục / Bỏ qua, khóa nút trong lúc chờ để tránh bấm hai lần
  const runAction = async (actionName, action) => {
    setBusyAction(actionName);
    await action(application);
    setBusyAction('');
  };

  const isBusy = busyAction !== '';
  // UC13 E2: tài khoản gia sư bị khóa thì không cho Continue
  let isTutorLocked = false;
  if (!tutor || tutor.is_active === false) {
    isTutorLocked = true;
  }
  const showLockedWarning = isTutorLocked && application.status === 'PENDING';

  return (
    <li className="review-card">
      <div className="review-card-top">
        <span className="review-card-avatar" aria-hidden="true">
          {tutor?.avatar_url ? <img src={tutor.avatar_url} alt="" loading="lazy" /> : avatarText}
        </span>
        <div className="review-card-identity">
          <p className="review-card-name">{tutorName}</p>
          {headline && <p className="item-meta">{headline}</p>}
          <p className="review-card-rating">{tutor ? <RatingText rating={tutor.average_rating} /> : null}</p>
        </div>
        <div className="review-card-badges">
          <PriorityBadge credits={application.credits_spent} />
          <span className={`status-badge tone-${badge.tone}`}>{badge.label}</span>
        </div>
      </div>

      {application.note ? (
        <p className="review-card-note">“{application.note}”</p>
      ) : (
        <p className="review-card-note is-empty">Gia sư chưa để lại lời nhắn.</p>
      )}
      <p className="item-meta">Đã ứng tuyển {formatDate(application.created_at)}</p>
      {showLockedWarning && (
        <p className="review-card-warning" role="status">
          Tài khoản gia sư này hiện không hoạt động nên không thể tiếp tục trao đổi.
        </p>
      )}

      <div className="review-card-actions">
        <button type="button" className="btn btn-outline btn-sm" disabled={isBusy} onClick={() => onViewDetails(application)}>
          Xem chi tiết
        </button>
        {application.status === 'PENDING' && (
          <>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={isBusy}
              onClick={() => runAction('skip', onSkip)}
            >
              {busyAction === 'skip' ? 'Đang bỏ qua...' : 'Bỏ qua'}
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={isBusy || isTutorLocked}
              onClick={() => runAction('continue', onContinue)}
            >
              {busyAction === 'continue' ? 'Đang mở...' : 'Tiếp tục'}
            </button>
          </>
        )}
      </div>

      {application.status === 'CONTINUED' && (
        <div className="review-card-chat">
          <span>Đã mở cuộc trò chuyện.</span>
          {application.conversation_id && <OpenChatLink to={`/parent/messages/${application.conversation_id}`} />}
        </div>
      )}
    </li>
  );
}
