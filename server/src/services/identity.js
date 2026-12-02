// Keeps the new organization, person and account records in step with the
// records the app runs on today (School, Admin, Driver).
//
// Phase 1 of the organization upgrade: nothing here changes who can sign in or
// what anyone sees. Admins still sign in with email and drivers with phone.
// Every change to a School, Admin or Driver is copied across by the
// identitySync plugin, and migrations/phase1Foundations.js fills in the
// records that existed before this code shipped. Both are safe to repeat.
import Organization from '../models/Organization.js';
import Person from '../models/Person.js';
import Account from '../models/Account.js';
import { normalizeGhanaPhone } from '../utils/phone.js';

const ORG_FIELDS = [
  'name',
  'code',
  'address',
  'contactEmail',
  'contactPhone',
  'logoUrl',
  'timezone',
  'gpsAddress',
  'lat',
  'lng',
  'arrivalRadius',
  'autoAtSchool',
  'status',
];

const clean = (v) => (typeof v === 'string' ? v.trim() : v);
const cleanEmail = (v) => (clean(v) ? String(v).trim().toLowerCase() : null);
const cleanPhone = (v) => (clean(v) ? normalizeGhanaPhone(v) : null);

/**
 * Copies a School into its Organization (same _id). The type is only set when
 * the organization is first created, so an organization marked "Other" stays
 * "Other" however often its School record changes.
 */
export async function mirrorSchool(school) {
  if (!school?._id) return null;
  const set = {};
  for (const f of ORG_FIELDS) if (school[f] !== undefined) set[f] = school[f];
  await Organization.updateOne(
    { _id: school._id },
    { $set: set, $setOnInsert: { type: 'School', createdAt: school.createdAt || new Date() } },
    { upsert: true }
  );
  return school._id;
}

/**
 * Finds the person a record belongs to, or makes one.
 *  1. Same email: same person.
 *  2. No email on the record: same phone means same person.
 *  3. Email on the record, and a person with that phone but no email yet:
 *     the same person, and their email is filled in.
 * Anything else is a new person. Two people sharing a phone (an office line)
 * therefore stay apart, and `sharedPhone` says so for the backfill report.
 */
export async function matchPerson({ name, email, phone }) {
  const e = cleanEmail(email);
  const p = cleanPhone(phone);

  if (e) {
    const byEmail = await Person.findOne({ email: e });
    if (byEmail) return { person: byEmail, how: 'email' };
  }
  if (p) {
    const byPhone = await Person.find({ phone: p }).sort({ createdAt: 1 });
    const free = byPhone.find((x) => !x.email);
    if (!e && byPhone.length) return { person: byPhone[0], how: 'phone' };
    if (e && free) {
      free.email = e;
      await free.save();
      return { person: free, how: 'phone' };
    }
    if (byPhone.length) {
      const person = await Person.create({ name: clean(name) || 'Unnamed', email: e, phone: p });
      return { person, how: 'new', sharedPhone: true };
    }
  }
  const person = await Person.create({ name: clean(name) || 'Unnamed', email: e, phone: p });
  return { person, how: 'new' };
}

async function rolesFor(kind, record) {
  if (kind === 'Driver') return { roles: ['driver'], organization: record.school };
  if (record.role === 'superadmin') return { roles: ['superadmin'], organization: null };
  // For Other organizations the admin also drives and is the rep (scope:
  // "Roles"). School admins keep a separate admin role.
  const org = record.school ? await Organization.findById(record.school).select('type').lean() : null;
  const roles = org?.type === 'Other' ? ['admin', 'driver', 'rep'] : ['admin'];
  return { roles, organization: record.school };
}

const personDetails = (kind, record) => ({
  name: kind === 'Driver' ? `${record.firstName || ''} ${record.lastName || ''}`.trim() : record.name,
  email: record.email,
  phone: record.phone,
});

/**
 * Makes sure an Admin or Driver record has its Account and Person.
 * Returns { account, created, how, sharedPhone } for reports.
 */
export async function syncLegacy(kind, record) {
  if (!record?._id) return null;
  const details = personDetails(kind, record);
  const { roles, organization } = await rolesFor(kind, record);
  const existing = await Account.findOne({ 'legacy.model': kind, 'legacy.id': record._id });

  if (existing) {
    // Contact details follow the record the person still signs in with.
    // Blank values never wipe what the person already has.
    const person = await Person.findById(existing.person);
    if (person) {
      if (clean(details.name)) person.name = clean(details.name);
      if (cleanEmail(details.email)) person.email = cleanEmail(details.email);
      if (cleanPhone(details.phone)) person.phone = cleanPhone(details.phone);
      if (person.isModified()) await person.save();
    }
    // Keep extra roles granted later (e.g. areaRep) and refresh the base ones.
    const extra = existing.roles.filter((r) => ['areaRep', 'assistant', 'personnel'].includes(r));
    existing.roles = [...new Set([...roles, ...extra])];
    existing.organization = organization;
    if (existing.isModified()) await existing.save();
    return { account: existing, created: false };
  }

  const match = await matchPerson(details);
  const account = await Account.create({
    person: match.person._id,
    organization,
    roles,
    legacy: { model: kind, id: record._id },
  });
  return { account, created: true, how: match.how, sharedPhone: Boolean(match.sharedPhone) };
}

/** An Admin or Driver was deleted: remove its account, and the person if nothing else is theirs. */
export async function removeLegacy(kind, id) {
  const account = await Account.findOneAndDelete({ 'legacy.model': kind, 'legacy.id': id });
  if (!account) return;
  const others = await Account.countDocuments({ person: account.person });
  if (!others) await Person.deleteOne({ _id: account.person });
}

/** Called when an organization's type changes, so admin roles follow it. */
export async function refreshAdminRoles(organizationId) {
  const accounts = await Account.find({ organization: organizationId, roles: 'admin' });
  const org = await Organization.findById(organizationId).select('type').lean();
  for (const a of accounts) {
    const base = org?.type === 'Other' ? ['admin', 'driver', 'rep'] : ['admin'];
    const keep = a.roles.filter((r) => !['admin', 'driver', 'rep'].includes(r));
    a.roles = [...new Set([...base, ...keep])];
    // eslint-disable-next-line no-await-in-loop
    if (a.isModified()) await a.save();
  }
}
