// Where uploaded stop audio (a short recording of the stop name) is kept.
//
// Render's disk is wiped on every deploy, so a real server needs cloud storage:
//   CLOUDINARY_URL=cloudinary://<api_key>:<api_secret>@<cloud_name>
// (copy it from the Cloudinary dashboard). Files go to the folder
// awabus/stop-audio, or CLOUDINARY_FOLDER if set.
//
// Without CLOUDINARY_URL, a development server keeps files in
// server/public/stop-audio (served at /stop-audio). In production without it,
// uploads are refused with a clear message instead of being lost on the next deploy.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const AUDIO_TYPES = {
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/wave': 'wav',
  'audio/ogg': 'ogg',
  'audio/webm': 'webm',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/aac': 'aac',
};
export const MAX_AUDIO_BYTES = 2 * 1024 * 1024; // a stop name is a few seconds

export const LOCAL_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'public', 'stop-audio');

function cloudinaryConfig() {
  const raw = (process.env.CLOUDINARY_URL || '').trim();
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (u.protocol !== 'cloudinary:' || !u.username || !u.password || !u.hostname) return null;
    return { key: decodeURIComponent(u.username), secret: decodeURIComponent(u.password), cloud: u.hostname };
  } catch {
    return null;
  }
}

/** 'cloudinary', 'local' or null (no storage: uploads are refused). */
export function storageMode() {
  if (cloudinaryConfig()) return 'cloudinary';
  if (process.env.NODE_ENV !== 'production') return 'local';
  return null;
}

/** Saves the audio and returns its public URL. */
export async function saveStopAudio({ buffer, contentType, name }) {
  const ext = AUDIO_TYPES[contentType];
  const mode = storageMode();
  if (mode === 'cloudinary') {
    const { key, secret, cloud } = cloudinaryConfig();
    const folder = (process.env.CLOUDINARY_FOLDER || 'awabus/stop-audio').trim();
    const timestamp = Math.floor(Date.now() / 1000);
    const params = { folder, public_id: name, timestamp };
    const toSign = Object.keys(params)
      .sort()
      .map((k) => `${k}=${params[k]}`)
      .join('&');
    const signature = crypto.createHash('sha1').update(toSign + secret).digest('hex');
    const form = new FormData();
    form.append('file', new Blob([buffer], { type: contentType }), `${name}.${ext}`);
    for (const [k, v] of Object.entries(params)) form.append(k, String(v));
    form.append('api_key', key);
    form.append('signature', signature);
    // Cloudinary files audio under "video".
    const r = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/video/upload`, { method: 'POST', body: form });
    const body = await r.json().catch(() => ({}));
    if (!r.ok || !body.secure_url) throw new Error(`Audio upload failed: ${body.error?.message || r.status}`);
    return body.secure_url;
  }
  if (mode === 'local') {
    await fs.mkdir(LOCAL_DIR, { recursive: true });
    const file = `${name}.${ext}`;
    await fs.writeFile(path.join(LOCAL_DIR, file), buffer);
    return `/stop-audio/${file}`;
  }
  const err = new Error('Stop audio storage is not set up on this server yet (CLOUDINARY_URL). The stop still rings with the generic sound.');
  err.statusCode = 503;
  throw err;
}
