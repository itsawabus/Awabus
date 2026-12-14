// End-to-end check for the organization upgrade, phase 2, against a throwaway
// LOCAL MongoDB replica set (dropped at start and end).
//
//   CHECK_MONGO_URI='mongodb://127.0.0.1:27017/awabus-check2?replicaSet=rs0' node src/scripts/checkPhase2.js
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

const uri = process.env.CHECK_MONGO_URI || '';
if (!/127\.0\.0\.1|localhost/.test(uri) || !/check/.test(uri)) {
  console.error('Set CHECK_MONGO_URI to a local database whose name contains "check". It is dropped.');
  process.exit(1);
}
let passed = 0;
const ok = (cond, msg) => {
  assert.ok(cond, msg);
  passed += 1;
  console.log(`  ok  ${msg}`);
};

await mongoose.connect(uri);
await mongoose.connection.dropDatabase();
await mongoose.disconnect();

const PORT = '5098';
const PW = 'Check#Pass1';
const server = spawn(process.execPath, ['src/index.js'], {
  env: { ...process.env, PORT, MONGO_URI: uri, JWT_SECRET: 'local-check-only', RATE_LIMITS: 'off', PARENT_ALERTS: 'false', NODE_ENV: 'development', CLOUDINARY_URL: '' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let logs = '';
server.stdout.on('data', (d) => (logs += d));
server.stderr.on('data', (d) => (logs += d));
for (let i = 0; i < 50 && !logs.includes('listening'); i += 1) await new Promise((r) => setTimeout(r, 200));
const base = `http://127.0.0.1:${PORT}`;
const call = async (method, path, body, token, extra = {}) => {
  const raw = body instanceof Buffer;
  const r = await fetch(base + '/api' + path, {
    method,
    headers: { ...(raw ? {} : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extra },
    body: body ? (raw ? body : JSON.stringify(body)) : undefined,
  });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};

try {
  await mongoose.connect(uri);
  const Admin = (await import('../models/Admin.js')).default;
  const Account = (await import('../models/Account.js')).default;
  const Organization = (await import('../models/Organization.js')).default;
  const { tenantContext } = await import('../utils/tenantContext.js');
  await tenantContext.runAsSystem(() => Admin.create({ school: null, name: 'Owner Check', email: 'owner@check.test', phone: '0244000000', password: PW, role: 'superadmin' }));
  const owner = (await call('POST', '/auth/login', { email: 'owner@check.test', password: PW })).body.token;

  console.log('Organizations');
  const gra = await call('POST', '/superadmin/schools', { type: 'Other', schoolName: 'Revenue Office', code: 'gra', adminName: 'Ama Admin', adminEmail: 'ama@check.test', adminPhone: '0244000011' }, owner);
  ok(gra.status === 201 && gra.body.school.code === 'GRA' && gra.body.school.type === 'Other', 'Super Admin creates an Other organization with short code GRA');
  const graId = gra.body.school._id;
  ok((await Organization.findById(graId).lean()).type === 'Other', 'its organization record says Other');
  const acc = await Account.findOne({ organization: graId }).lean();
  ok(acc && acc.roles.join() === 'admin,driver,rep', 'its admin is also driver and rep');
  ok((await call('POST', '/superadmin/schools', { type: 'Other', schoolName: 'Another', code: 'GRA', adminName: 'B', adminEmail: 'b@check.test', adminPhone: '0244000012' }, owner)).status === 409, 'a taken short code is refused');
  ok((await call('POST', '/superadmin/schools', { schoolName: 'Bad code', code: 'G R A', adminName: 'C', adminEmail: 'c@check.test', adminPhone: '0244000013' }, owner)).status === 400, 'a badly formed short code is refused');
  const sch = await call('POST', '/superadmin/schools', { schoolName: 'Plain School', adminName: 'D', adminEmail: 'd@check.test', adminPhone: '0244000014' }, owner);
  ok(sch.status === 201 && sch.body.school.type === 'School', 'a school is still created as before');

  const view = { 'X-View-School': graId };
  ok((await call('GET', '/school', null, owner, view)).body.data.organization.labels.routes === 'Areas', 'an Other organization calls its routes Areas');

  console.log('Stops');
  const area = await call('POST', '/routes', { name: 'Kasoa area', stops: [{ name: 'Mallam junction', lat: 5.57, lng: -0.28 }, { name: 'Kasoa tollbooth', lat: 5.53, lng: -0.41 }] }, owner, view);
  ok(area.status === 201 && area.body.data.stops.every((s) => s._id && s.version === 1), 'new stops get an id and version 1');
  const areaId = area.body.data._id;
  const [s1, s2] = area.body.data.stops;

  const up = await call('PUT', `/routes/${areaId}/stops/${s1._id}/audio`, Buffer.from('ID3fake-mp3'), owner, { ...view, 'Content-Type': 'audio/mpeg' });
  ok(up.status === 200 && up.body.data.audioUrl.startsWith('/stop-audio/'), 'audio uploads for a stop (local storage on a dev server)');
  const file = await fetch(base + up.body.data.audioUrl);
  ok(file.status === 200, 'the uploaded audio can be played back');
  ok((await call('PUT', `/routes/${areaId}/stops/${s1._id}/audio`, Buffer.from('x'), owner, { ...view, 'Content-Type': 'text/plain' })).status === 415, 'a non-audio file is refused');

  // Move stop 1 (keeps audio), rename stop 2, add a new one, keep order.
  const moved = await call('PUT', `/routes/${areaId}`, { stops: [{ _id: s1._id, name: 'Mallam junction', lat: 5.571, lng: -0.281 }, { _id: s2._id, name: 'Kasoa toll booth', lat: 5.53, lng: -0.41 }, { name: 'Buduburam', lat: 5.52, lng: -0.46 }] }, owner, view);
  const [m1, m2, m3] = moved.body.data.stops;
  ok(String(m1._id) === String(s1._id) && m1.version === 2 && m1.audioUrl === up.body.data.audioUrl, 'moving a stop keeps its id and audio, version goes up');
  ok(String(m2._id) === String(s2._id) && m2.version === 2 && m2.audioUrl === '', 'renaming a stop keeps its id, clears its audio, version goes up');
  ok(m3._id && m3.version === 1, 'a new stop gets its own id');
  const same = await call('PUT', `/routes/${areaId}`, { stops: moved.body.data.stops.map(({ _id, name, lat, lng }) => ({ _id, name, lat, lng })) }, owner, view);
  ok(same.body.data.stops.every((s, i) => s.version === moved.body.data.stops[i].version), 'saving without changes keeps every version');

  console.log('Stop suggestions');
  const StopSuggestion = (await import('../models/StopSuggestion.js')).default;
  const [a, b] = await StopSuggestion.create([
    { school: graId, route: areaId, name: 'Weija junction', lat: 5.56, lng: -0.336 },
    { school: graId, route: areaId, name: 'Too close', lat: 5.571, lng: -0.281 },
  ]);
  const list = await call('GET', '/stop-suggestions?status=Pending', null, owner, view);
  ok(list.status === 200 && list.body.pending === 2, 'the admin sees two waiting suggestions');
  const appr = await call('POST', `/stop-suggestions/${a._id}/approve`, { name: 'Weija junction (old road)' }, owner, view);
  ok(appr.status === 200 && appr.body.stop.name === 'Weija junction (old road)' && !appr.body.stop.audioUrl, 'approving adds the stop (with a corrected name), no audio yet');
  const after = await call('GET', `/routes/${areaId}`, null, owner, view);
  ok(after.body.data.stops.length === 4 && after.body.data.stops[3].order === 4, 'it joins the end of the area list');
  ok((await call('POST', `/stop-suggestions/${a._id}/approve`, {}, owner, view)).status === 409, 'a suggestion cannot be approved twice');
  const rej = await call('POST', `/stop-suggestions/${b._id}/reject`, { reason: 'Too close to Mallam' }, owner, view);
  ok(rej.status === 200 && rej.body.data.status === 'Rejected', 'rejecting keeps it off the list, with the reason');

  console.log('Schools unchanged');
  const schAdmin = await Admin.findOne({ email: 'd@check.test' }).setOptions({ skipTenantScope: true });
  schAdmin.password = PW;
  await tenantContext.runAsSystem(() => schAdmin.save());
  const T = (await call('POST', '/auth/login', { email: 'd@check.test', password: PW })).body.token;
  ok(Boolean(T), 'school admin signs in with email as before');
  const rt = await call('POST', '/routes', { name: 'School route', stops: [{ name: 'Gate', lat: 5.6, lng: -0.18 }] }, T);
  const rt2 = await call('PUT', `/routes/${rt.body.data._id}`, { stops: [{ name: 'Main gate', lat: 5.6, lng: -0.18 }] }, T);
  ok(rt2.status === 200 && rt2.body.data.stops[0].name === 'Main gate', 'a school route saved the old way (no stop ids) still works');
  ok((await call('GET', '/stop-suggestions', null, T)).body.data.length === 0, 'a school sees none of the organization suggestions');
  ok((await call('GET', '/school', null, T)).body.data.organization.labels.routes === 'Routes', 'a school still calls them Routes');
} finally {
  server.kill();
  await mongoose.connection.dropDatabase().catch(() => {});
  await mongoose.disconnect();
}
console.log(`\n${passed} checks passed.`);
