import asyncHandler from 'express-async-handler';
import mongoose from 'mongoose';
import Route from '../models/Route.js';
import StopSuggestion from '../models/StopSuggestion.js';
import { saveStopAudio, AUDIO_TYPES, MAX_AUDIO_BYTES, storageMode } from '../services/audioStorage.js';
import { inGhana } from '../utils/geo.js';
import { getPagination, buildPaginationMeta } from '../utils/pagination.js';

const MAX_STOPS = 50;

async function findStop(req, res) {
  if (!mongoose.isValidObjectId(req.params.id) || !mongoose.isValidObjectId(req.params.stopId)) {
    res.status(404);
    throw new Error('Stop not found');
  }
  const route = await Route.findById(req.params.id);
  const stop = route?.stops.id(req.params.stopId);
  if (!stop) {
    res.status(404);
    throw new Error('Stop not found. If you just added it, save the stops first.');
  }
  return { route, stop };
}

// @desc    Whether stop audio can be uploaded on this server
// @route   GET /api/routes/meta/audio
export const getAudioSettings = asyncHandler(async (req, res) => {
  res.json({ success: true, data: { storage: storageMode(), types: Object.keys(AUDIO_TYPES), maxBytes: MAX_AUDIO_BYTES } });
});

// @desc    Upload the recorded name of a stop (raw audio body, Content-Type audio/*)
// @route   PUT /api/routes/:id/stops/:stopId/audio
export const uploadStopAudio = asyncHandler(async (req, res) => {
  const { route, stop } = await findStop(req, res);
  const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (!AUDIO_TYPES[type]) {
    res.status(415);
    throw new Error('Upload an audio file: MP3, WAV, M4A, OGG or WEBM.');
  }
  const buffer = Buffer.isBuffer(req.body) ? req.body : null;
  if (!buffer?.length) {
    res.status(400);
    throw new Error('The audio file is empty.');
  }
  let url;
  try {
    url = await saveStopAudio({ buffer, contentType: type, name: `${route.school}-${stop._id}-v${stop.version || 1}-${Date.now()}` });
  } catch (err) {
    res.status(err.statusCode || 502);
    throw err;
  }
  stop.audioUrl = url;
  stop.audioUploadedAt = new Date();
  await route.save();
  res.json({ success: true, data: stop });
});

// @desc    Remove a stop's audio (it rings with the generic sound again)
// @route   DELETE /api/routes/:id/stops/:stopId/audio
export const deleteStopAudio = asyncHandler(async (req, res) => {
  const { route, stop } = await findStop(req, res);
  stop.audioUrl = '';
  stop.audioUploadedAt = null;
  await route.save();
  res.json({ success: true, data: stop });
});

// @desc    Stop suggestions from personnel (newest first)
// @route   GET /api/stop-suggestions?status=Pending|Approved|Rejected
export const listSuggestions = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query, 20);
  const filter = {};
  if (['Pending', 'Approved', 'Rejected'].includes(req.query.status)) filter.status = req.query.status;
  const [items, total, pending] = await Promise.all([
    StopSuggestion.find(filter).populate('route', 'routeId name').sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    StopSuggestion.countDocuments(filter),
    StopSuggestion.countDocuments({ status: 'Pending' }),
  ]);
  res.json({ success: true, data: items, meta: buildPaginationMeta(total, page, limit), pending });
});

async function pendingSuggestion(req, res) {
  const s = mongoose.isValidObjectId(req.params.id) ? await StopSuggestion.findById(req.params.id) : null;
  if (!s) {
    res.status(404);
    throw new Error('Suggestion not found');
  }
  if (s.status !== 'Pending') {
    res.status(409);
    throw new Error(`This suggestion was already ${s.status.toLowerCase()}.`);
  }
  return s;
}

// @desc    Approve: the stop joins the end of its area's list, with no audio yet
// @route   POST /api/stop-suggestions/:id/approve   body: { name?, lat?, lng? } to correct it first
export const approveSuggestion = asyncHandler(async (req, res) => {
  const s = await pendingSuggestion(req, res);
  const route = await Route.findById(s.route);
  if (!route) {
    res.status(409);
    throw new Error('The area this stop was suggested for no longer exists. Reject it instead.');
  }
  const name = String(req.body?.name ?? s.name).trim();
  const lat = Number(req.body?.lat ?? s.lat);
  const lng = Number(req.body?.lng ?? s.lng);
  if (name.length < 2 || name.length > 80) {
    res.status(400);
    throw new Error('The stop needs a name (2-80 characters)');
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !inGhana(lat, lng)) {
    res.status(400);
    throw new Error('The stop must be a place in Ghana');
  }
  if (route.stops.length >= MAX_STOPS) {
    res.status(409);
    throw new Error(`This area already has ${MAX_STOPS} stops, the most allowed.`);
  }
  route.stops.push({ name, lat, lng, order: route.stops.length + 1 });
  await route.save();
  const stop = route.stops[route.stops.length - 1];
  Object.assign(s, { name, lat, lng, status: 'Approved', decidedBy: req.admin._id, decidedAt: new Date(), stopId: stop._id });
  await s.save();
  res.json({ success: true, data: s, stop });
});

// @desc    Reject a suggested stop
// @route   POST /api/stop-suggestions/:id/reject   body: { reason? }
export const rejectSuggestion = asyncHandler(async (req, res) => {
  const s = await pendingSuggestion(req, res);
  Object.assign(s, { status: 'Rejected', decidedBy: req.admin._id, decidedAt: new Date(), reason: String(req.body?.reason || '').trim().slice(0, 200) });
  await s.save();
  res.json({ success: true, data: s });
});
