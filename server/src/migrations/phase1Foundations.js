import mongoose from 'mongoose';
import Admin from '../models/Admin.js';
import Driver from '../models/Driver.js';
import Organization from '../models/Organization.js';
import Person from '../models/Person.js';
import Account from '../models/Account.js';
import { tenantContext } from '../utils/tenantContext.js';
import { orgCodeProblem } from '../utils/orgCode.js';
import { schoolsToOrganizations } from './schoolsToOrganizations.js';
import { syncLegacy } from '../services/identity.js';

/**
 * Organization upgrade, phase 1. Fills in the new records from the ones the
 * app runs on, without changing any of the old ones:
 *   1. every School gets its Organization (same _id, type School);
 *   2. every Admin and Driver gets an Account, linked to a Person found by
 *      email or phone (one person can end up with several accounts).
 *
 *   node src/migrations/phase1Foundations.js          # dry run: reports only
 *   node src/migrations/phase1Foundations.js --apply  # writes the new records
 *
 * Safe to run again at any time: it only adds what is missing and refreshes
 * roles. Sign-in is untouched (admins: email, drivers: phone).
 */
export async function phase1Foundations({ apply = false } = {}) {
  const orgs = await schoolsToOrganizations({ apply });

  return tenantContext.runAsSystem(async () => {
    const admins = await Admin.find({}).lean();
    const drivers = await Driver.find({}).lean();
    const linked = new Set(
      (await Account.find({ 'legacy.id': { $ne: null } }).select('legacy').lean()).map((a) => `${a.legacy.model}:${a.legacy.id}`)
    );

    const report = {
      applied: apply,
      organizations: orgs,
      admins: admins.length,
      drivers: drivers.length,
      accountsCreated: 0,
      accountsAlreadyThere: 0,
      matchedByEmail: 0,
      matchedByPhone: 0,
      sharedPhones: [],
      invalidCodes: [],
      problems: [...orgs.problems],
    };

    const all = [...admins.map((r) => ['Admin', r]), ...drivers.map((r) => ['Driver', r])];
    for (const [kind, rec] of all) {
      if (!apply) {
        if (linked.has(`${kind}:${rec._id}`)) report.accountsAlreadyThere += 1;
        else report.accountsCreated += 1; // would be created
        continue;
      }
      try {
        // eslint-disable-next-line no-await-in-loop
        const r = await syncLegacy(kind, rec);
        if (r.created) report.accountsCreated += 1;
        else report.accountsAlreadyThere += 1;
        if (r.how === 'email') report.matchedByEmail += 1;
        if (r.how === 'phone') report.matchedByPhone += 1;
        if (r.sharedPhone) report.sharedPhones.push(`${kind} ${rec._id}`);
      } catch (err) {
        report.problems.push(`${kind} ${rec._id}: ${err.message}`);
      }
    }

    const orgList = await Organization.find({}).select('name code').lean();
    for (const o of orgList) {
      const problem = orgCodeProblem(o.code);
      if (problem) report.invalidCodes.push(`${o.name} (${o.code}): ${problem}`);
    }

    if (apply) {
      const accounts = await Account.countDocuments({ 'legacy.id': { $ne: null } });
      if (accounts < all.length) report.problems.push(`only ${accounts} of ${all.length} records have an account`);
      report.people = await Person.countDocuments({});
      report.accounts = await Account.countDocuments({});
    }
    return report;
  });
}

if (process.argv[1] && process.argv[1].endsWith('phase1Foundations.js')) {
  await import('dotenv/config');
  if (!process.env.MONGO_URI) {
    console.error('MONGO_URI is not set (server/.env or the environment).');
    process.exit(1);
  }
  await mongoose.connect(process.env.MONGO_URI);
  const apply = process.argv.includes('--apply');
  const result = await phase1Foundations({ apply });
  console.log(JSON.stringify(result, null, 2));
  if (!apply) console.log('\nDry run only. Run again with --apply to write the records.');
  await mongoose.disconnect();
  process.exit(result.problems.length ? 1 : 0);
}
