// End-to-end check for the organization upgrade, phase 1. Run it against a
// throwaway LOCAL MongoDB replica set only: it drops the database it uses.
//
//   CHECK_MONGO_URI='mongodb://127.0.0.1:27017/awabus-check?replicaSet=rs0' node src/scripts/checkPhase1.js
//
// 1. Builds an "old" database the way it looks today (no organizations,
//    people or accounts), with raw writes that skip the new code.
// 2. Runs the backfill as a dry run (must write nothing), then for real,
//    then again (must change nothing).
// 3. Starts the real API and checks that admin email sign-in and driver phone
//    sign-in still work, and that creating, editing and deleting a driver,
//    creating a school, suspending it and moving it keep the new records in step.
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';

const uri = process.env.CHECK_MONGO_URI || '';
if (!/127\.0\.0\.1|localhost/.test(uri) || !/check/.test(uri)) {
  console.error('Set CHECK_MONGO_URI to a local database whose name contains "check". It is dropped.');
  process.exit(1);
}
process.env.MONGO_URI = uri;

const { phase1Foundations } = await import('../migrations/phase1Foundations.js');
const Person = (await import('../models/Person.js')).default;
const Account = (await import('../models/Account.js')).default;
const Organization = (await import('../models/Organization.js')).default;

let passed = 0;
const ok = (cond, msg) => {
  assert.ok(cond, msg);
  passed += 1;
  console.log(`  ok  ${msg}`);
};

await mongoose.connect(uri);
await mongoose.connection.dropDatabase();
const db = mongoose.connection;
const id = () => new mongoose.Types.ObjectId();
const pw = await bcrypt.hash('Check#Pass1', 10);
const now = new Date();

// --- 1. An old database
const S1 = id();
const S2 = id();
await db.collection('schools').insertMany([
  { _id: S1, name: 'Old School', code: 'OLD-SCHOOL', status: 'Active', timezone: 'Africa/Accra', createdAt: now },
  { _id: S2, name: 'Bad Code', code: 'BAD-', status: 'Active', timezone: 'Africa/Accra', createdAt: now },
]);
const A1 = id();
const A2 = id();
await db.collection('admins').insertMany([
  { _id: id(), school: null, name: 'Platform Owner', email: 'owner@check.test', phone: '+233244000000', role: 'superadmin', password: pw },
  { _id: A1, school: S1, name: 'Admin One', email: 'one@check.test', phone: '+233244000001', role: 'admin', password: pw },
  // Shares the office line with Admin One: must stay a separate person.
  { _id: A2, school: S2, name: 'Admin Two', email: 'two@check.test', phone: '+233244000001', role: 'admin', password: pw },
]);
const D1 = id();
const D2 = id();
await db.collection('drivers').insertMany([
  // Same email as Admin One: same person.
  { _id: D1, school: S1, firstName: 'Admin', lastName: 'One', phone: '0244000009', email: 'one@check.test', licenseNumber: 'L-1', password: pw, status: 'Active' },
  // Phone saved in the old 0... format, no email.
  { _id: D2, school: S2, firstName: 'Kojo', lastName: 'Driver', phone: '0244000003', licenseNumber: 'L-2', password: pw, status: 'Active' },
]);

console.log('Backfill');
const dry = await phase1Foundations({ apply: false });
ok(dry.accountsCreated === 5, 'dry run counts 5 accounts to create');
ok((await Person.countDocuments()) === 0 && (await Account.countDocuments()) === 0, 'dry run writes no people or accounts');
ok((await Organization.countDocuments()) === 0, 'dry run writes no organizations');

const run1 = await phase1Foundations({ apply: true });
ok(run1.problems.length === 0, `apply has no problems ${JSON.stringify(run1.problems)}`);
ok((await Organization.countDocuments({ type: 'School' })) === 2, 'both schools became School organizations with the same id');
ok(run1.accounts === 5, 'five accounts made');
ok(run1.people === 4, 'four people (driver D1 joined Admin One by email)');
ok(run1.sharedPhones.length === 1, 'shared office phone reported, not merged');
ok(run1.invalidCodes.length === 1 && run1.invalidCodes[0].includes('BAD-'), 'invalid short code reported');
const a1 = await Account.findOne({ 'legacy.id': A1 }).lean();
const d1 = await Account.findOne({ 'legacy.id': D1 }).lean();
ok(String(a1.person) === String(d1.person), 'admin and driver accounts share one person');
ok(a1.roles.join() === 'admin' && d1.roles.join() === 'driver', 'school roles: admin and driver kept separate');
const sa = await Account.findOne({ roles: 'superadmin' }).lean();
ok(sa && sa.organization === null, 'super admin account has no organization');
const kojo = await Person.findOne({ name: 'Kojo Driver' }).lean();
ok(kojo.phone === '+233244000003', 'old-format phone stored normalized on the person');

const run2 = await phase1Foundations({ apply: true });
ok(run2.accountsCreated === 0 && run2.people === 4 && run2.accounts === 5, 'second run changes nothing');
ok((await db.collection('admins').countDocuments()) === 3 && (await db.collection('drivers').countDocuments()) === 2, 'old records untouched');

// Marking an organization Other gives its admin the driver and rep roles.
const { refreshAdminRoles } = await import('../services/identity.js');
await Organization.updateOne({ _id: S1 }, { $set: { type: 'Other' } });
await refreshAdminRoles(S1);
ok((await Account.findOne({ 'legacy.id': A1 }).lean()).roles.join() === 'admin,driver,rep', 'Other organization admin gets admin, driver and rep');
await Organization.updateOne({ _id: S1 }, { $set: { type: 'School' } });
await refreshAdminRoles(S1);
ok((await Account.findOne({ 'legacy.id': A1 }).lean()).roles.join() === 'admin', 'back to School: admin only');

// --- 3. The real API
console.log('API');
const PORT = '5099';
const server = spawn(process.execPath, ['src/index.js'], {
  env: { ...process.env, PORT, MONGO_URI: uri, JWT_SECRET: 'local-check-only-not-a-secret', RATE_LIMITS: 'off', PARENT_ALERTS: 'false', NODE_ENV: 'development' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let logs = '';
server.stdout.on('data', (d) => (logs += d));
server.stderr.on('data', (d) => (logs += d));
const base = `http://127.0.0.1:${PORT}/api`;
for (let i = 0; i < 50 && !logs.includes('listening'); i += 1) await new Promise((r) => setTimeout(r, 200));

const call = async (method, path, body, token) => {
  const r = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};

try {
  const login = await call('POST', '/auth/login', { email: 'one@check.test', password: 'Check#Pass1' });
  ok(login.status === 200 && login.body.token, 'admin signs in with email and password as before');
  ok((await call('POST', '/auth/login', { email: 'one@check.test', password: 'wrong' })).status === 401, 'wrong admin password still refused');
  const dlogin = await call('POST', '/driver-app/auth/login', { phone: '0244000003', password: 'Check#Pass1' });
  ok(dlogin.status === 200 && dlogin.body.token, 'driver signs in with phone and password as before');
  const owner = (await call('POST', '/auth/login', { email: 'owner@check.test', password: 'Check#Pass1' })).body.token;
  ok(Boolean(owner), 'super admin signs in with email as before');

  const T = login.body.token;
  const me = await call('GET', '/school', null, T);
  ok(me.status === 200 && me.body.data.organization?.type === 'School', 'school details now say the organization type');

  // Driver created, edited and deleted through the portal
  const route = await call('POST', '/routes', { routeId: 'RT-9', name: 'Check route', stops: [{ name: 'Stop A', order: 1, lat: 5.6, lng: -0.18 }] }, T);
  const bus = await call('POST', '/buses', { plateNumber: 'GR-9-24', name: 'Check bus', type: 'Standard', assignedRoute: route.body.data?._id }, T);
  const busId = bus.body.data?._id;
  if (!busId) throw new Error(`setup failed: route ${route.status} ${JSON.stringify(route.body).slice(0, 200)} bus ${bus.status} ${JSON.stringify(bus.body).slice(0, 200)}`);
  const created = await call('POST', '/drivers', { firstName: 'New', lastName: 'Driver', phone: '0244000077', licenseNumber: 'GHA-123456789-01', licenseExpiry: '2030-01-01', assignedBus: busId, emergencyContactName: 'Ama Driver', emergencyContactRelation: 'Spouse', emergencyContactPhone: '0244000088' }, T);
  ok(created.status === 201, `driver created through the portal (${created.status} ${created.body.message || ''})`);
  const newId = created.body.data?._id;
  let acc = await Account.findOne({ 'legacy.id': newId }).populate('person').lean();
  ok(acc && acc.roles.join() === 'driver' && acc.person.phone === '+233244000077', 'new driver got an account and person straight away');
  await call('PUT', `/drivers/${newId}`, { firstName: 'Renamed', lastName: 'Driver', phone: '0244000078' }, T);
  acc = await Account.findOne({ 'legacy.id': newId }).populate('person').lean();
  ok(acc.person.name === 'Renamed Driver' && acc.person.phone === '+233244000078', 'editing the driver updates the person');
  const del = await call('DELETE', `/drivers/${newId}`, null, T);
  ok(del.status === 200, 'driver deleted through the portal');
  ok(!(await Account.exists({ 'legacy.id': newId })) && !(await Person.exists({ _id: acc.person._id })), 'deleting the driver removes the account and person');

  // School created, suspended and moved through the Platform page
  const made = await call('POST', '/superadmin/schools', { schoolName: "St. Mary's School", adminName: 'Mary Admin', adminEmail: 'mary@check.test', adminPhone: '0244000055' }, owner);
  ok(made.status === 201 && made.body.school.code === 'ST-MARYS-SCHOOL', `new school gets a valid code (${made.body.school?.code})`);
  const orgId = made.body.school._id;
  const org = await Organization.findById(orgId).lean();
  ok(org && org.type === 'School' && org.code === 'ST-MARYS-SCHOOL', 'new school has its organization');
  ok(await Account.exists({ organization: orgId, roles: 'admin' }), 'new school admin has an account');
  await call('PATCH', `/superadmin/schools/${orgId}/status`, { status: 'Suspended' }, owner);
  ok((await Organization.findById(orgId).lean()).status === 'Suspended', 'suspending the school updates the organization');
  await call('PUT', '/school/location', { lat: 5.61, lng: -0.2, gpsAddress: 'GA-123-4567' }, T);
  ok((await Organization.findById(S1).lean()).lat === 5.61, 'moving the school updates the organization');

  const orgs = await call('GET', '/superadmin/organizations', null, owner);
  ok(orgs.status === 200 && orgs.body.organizations.length === 3, 'Platform lists the organizations');
  const people = await call('GET', '/superadmin/people', null, owner);
  ok(people.status === 200 && people.body.summary.withSeveralAccounts === 1, 'Platform lists people, one with several accounts');
  ok((await call('GET', '/superadmin/people', null, T)).status === 403, 'school admins cannot see the people list');
} finally {
  server.kill();
}

await mongoose.connection.dropDatabase();
await mongoose.disconnect();
console.log(`\n${passed} checks passed.`);
