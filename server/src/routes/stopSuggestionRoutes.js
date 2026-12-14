import express from 'express';
import { protectAdmin, schoolScope } from '../middleware/auth.js';
import { listSuggestions, approveSuggestion, rejectSuggestion } from '../controllers/stopController.js';

const router = express.Router();
router.use(protectAdmin, schoolScope);
router.get('/', listSuggestions);
router.post('/:id/approve', approveSuggestion);
router.post('/:id/reject', rejectSuggestion);
export default router;
