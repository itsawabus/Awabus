import express from 'express';
import {
  getRoutes,
  getRouteById,
  createRoute,
  updateRoute,
  deleteRoute,
  getRouteOptions,
} from '../controllers/routeController.js';
import { getAudioSettings, uploadStopAudio, deleteStopAudio } from '../controllers/stopController.js';
import { MAX_AUDIO_BYTES } from '../services/audioStorage.js';
import { protectAdmin, schoolScope } from '../middleware/auth.js';

const router = express.Router();

router.use(protectAdmin, schoolScope);

router.get('/meta/options', getRouteOptions);
router.get('/meta/audio', getAudioSettings);
router
  .route('/:id/stops/:stopId/audio')
  .put(express.raw({ type: 'audio/*', limit: MAX_AUDIO_BYTES }), uploadStopAudio)
  .delete(deleteStopAudio);
router.route('/').get(getRoutes).post(createRoute);
router.route('/:id').get(getRouteById).put(updateRoute).delete(deleteRoute);

export default router;
