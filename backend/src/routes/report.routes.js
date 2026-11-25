// [Backend · route] Báo cáo vi phạm, gắn ở /api/report/v1 (UC38)
// Do nút "Báo cáo" (ReportContentButton) trên hồ sơ gia sư và chi tiết yêu cầu gọi
import { Router } from 'express';
import { authentication, authorize } from '../common/middlewares/auth.middleware.js';
import { validator } from '../common/validator/validator.js';
import { reportSchema } from '../common/validator/reportSchema.js';
import * as reportController from '../controllers/report.controller.js';

export const reportRoutes = Router();

// UC38 – SDS 9.2 ReportRoutes: người dùng (không phải Admin) báo cáo bài đăng / yêu cầu vi phạm
reportRoutes.post(
  '/',
  authentication,
  authorize('PARENT', 'TUTOR', 'STUDENT'),
  validator(reportSchema),
  reportController.createReport
);
