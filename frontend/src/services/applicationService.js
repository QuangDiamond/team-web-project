// [Frontend · service] Gọi API /api/applications/v1; continue/skip là UC13 của Chiến
import api from './api.js';

// UC12 – Apply to Request. data: { request_id, note }
const BASE_URL = '/applications/v1';

// Gia sư gửi đơn ứng tuyển vào một yêu cầu tìm gia sư. data: { request_id, note }
export const applyToRequest = (data) => api.post(BASE_URL, data);
// Gia sư xem danh sách đơn ứng tuyển mình đã gửi. params: { status, page, limit }
export const getMyApplications = (params) => api.get(`${BASE_URL}/mine`, { params });
// Gia sư rút lại đơn ứng tuyển đang chờ phụ huynh xem xét
export const withdrawApplication = (applicationId) => api.patch(`${BASE_URL}/${applicationId}/withdraw`);

// Phụ huynh duyệt đơn ứng tuyển vào request của mình: Continue mở hội thoại 1-1, Skip bỏ qua
export const getReceivedApplications = (requestId, params) =>
  api.get(`/parent-requests/v1/${requestId}/applications`, { params });
// UC13 – Phụ huynh chọn "Tiếp tục" với đơn: mở hội thoại 1-1 với gia sư, phụ huynh không tốn credit
export const continueApplication = (applicationId) => api.patch(`${BASE_URL}/${applicationId}/continue`);
// UC13 A1 – Phụ huynh "Bỏ qua" đơn: credit gia sư đã trả không được hoàn lại
export const skipApplication = (applicationId) => api.patch(`${BASE_URL}/${applicationId}/skip`);
