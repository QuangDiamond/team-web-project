// [Frontend · service] Gọi API /api/invitations/v1; received/accept/decline là UC15 của Chiến
import api from './api.js';

// UC14 – Invite Tutor. data: { request_id, tutor_profile_id, message }
const BASE_URL = '/invitations/v1';

// Phụ huynh gửi lời mời gia sư vào một yêu cầu của mình. data: { request_id, tutor_profile_id, message }
export const inviteTutor = (data) => api.post(BASE_URL, data);
// Tất cả gia sư đang hoạt động để phụ huynh xem và mời. params: { q, page, limit }
export const getInvitableTutors = (params) => api.get(`${BASE_URL}/tutors`, { params });
// Phụ huynh xem các lời mời mình đã gửi. params: { status, page, limit }
export const getMyInvitations = (params) => api.get(`${BASE_URL}/mine`, { params });
// Phụ huynh hủy lời mời đang chờ gia sư phản hồi
export const cancelInvitation = (invitationId) => api.patch(`${BASE_URL}/${invitationId}/cancel`);

// Gia sư xem và phản hồi lời mời: Accept mở hội thoại 1-1, Decline từ chối
export const getReceivedInvitations = (params) => api.get(`${BASE_URL}/received`, { params });
// UC15 – Gia sư chấp nhận lời mời: mở hội thoại 1-1 với phụ huynh (yêu cầu phải còn mở – E2)
export const acceptInvitation = (invitationId) => api.patch(`${BASE_URL}/${invitationId}/accept`);
// UC15 A1 – Gia sư từ chối lời mời (lời mời → DECLINED; backend hiện không gửi thông báo cho phụ huynh)
export const declineInvitation = (invitationId) => api.patch(`${BASE_URL}/${invitationId}/decline`);
