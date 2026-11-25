// [Frontend · service] Gọi API /api/agreements/v1 (UC16 + đánh giá); dùng ở MyConnections.jsx và ChatAgreementButton.jsx
import api from './api.js';

const BASE_URL = '/agreements/v1';

// UC16 / UC18 – Confirm Tutoring Agreement & Contracts
// Lấy danh sách kết nối (hội thoại 1-1) kèm thỏa thuận của người dùng hiện tại cho trang Thỏa thuận
export const getConnections = async () => {
  const response = await api.get(BASE_URL);
  return response.data;
};

// UC16 – Đề xuất thỏa thuận trong cuộc trò chuyện. data: { conversation_id, agreed_subject, agreed_schedule, agreed_price }
export const proposeAgreement = async (data) => {
  const response = await api.post(`${BASE_URL}/propose`, data);
  return response.data;
};

// UC16 – Bên còn lại phản hồi đề xuất. action: 'CONFIRM' | 'REJECT' (người đề xuất dùng 'CANCEL' để hủy)
export const confirmAgreement = async (agreementId, action) => {
  const response = await api.post(`${BASE_URL}/${agreementId}/confirm`, { action });
  return response.data;
};

// Phụ huynh đánh giá gia sư sau khi thỏa thuận đã được xác nhận. payload: { rating, knowledge_rating?, punctuality_rating?, communication_rating?, comment? }
export const rateTutor = async (agreementId, payload) => {
  const response = await api.post(`${BASE_URL}/${agreementId}/rate`, payload);
  return response.data;
};
