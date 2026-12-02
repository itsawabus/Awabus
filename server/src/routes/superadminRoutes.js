import express from 'express';
import { protectAdmin } from '../middleware/auth.js';
import { requireSuperadmin } from '../middleware/superadmin.js';
import { limit } from '../middleware/rateLimit.js';
import { getHealth, getMessages, sendTestSms, getErrors, deleteErrors, getLiveTest, postLiveTest, deleteLiveTest } from '../controllers/systemController.js';
import {
  getAnalytics,
  getInsights,
  listSchools,
  createSchool,
  updateSchoolStatus,
  createAdminSetupCode,
  listOrganizations,
  listPeople,
} from '../controllers/superadminController.js';

const router = express.Router();

router.use(protectAdmin, requireSuperadmin);

router.get('/analytics', getAnalytics);
router.get('/insights', getInsights);

// Developer tools (System page)
router.get('/system/health', getHealth);
router.get('/system/messages', getMessages);
router.post('/system/messages/test', limit('test-sms', { max: 10, windowMinutes: 60, by: (req) => req.admin?._id }), sendTestSms);
router
  .route('/system/live-test')
  .get(getLiveTest)
  .post(limit('live-test', { max: 5, windowMinutes: 60, by: (req) => req.admin?._id }), postLiveTest)
  .delete(deleteLiveTest);
router.route('/system/errors').get(getErrors).delete(deleteErrors);
router.get('/schools', listSchools);
router.post('/schools', createSchool);
router.patch('/schools/:id/status', updateSchoolStatus);
router.post('/schools/:id/setup-code', createAdminSetupCode);

// Organization upgrade (phase 1): read-only views of the new records.
router.get('/organizations', listOrganizations);
router.get('/people', listPeople);

export default router;