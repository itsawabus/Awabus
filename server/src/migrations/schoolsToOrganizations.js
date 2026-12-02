import mongoose from 'mongoose';
import Organization from '../models/Organization.js';
import { tenantContext } from '../utils/tenantContext.js';

/**
 * Copies every School into the organizations collection, keeping its _id, so
 * every reference to a school (routes, trips, drivers, students, admins, ...)
 * stays valid without being rewritten. The School collection is not changed.
 *
 *   node src/migrations/schoolsToOrganizations.js          # dry run (default)
 *   node src/migrations/schoolsToOrganizations.js --apply  # write the copies
 *
 * Safe to re-run: existing organization records are left alone, and only
 * missing ones are inserted. Afterwards it checks counts and that each copy
 * matches its School on the fields that matter.
 */
const CHECK_FIELDS = ['name', 'code', 'status', 'timezone'];

export async function schoolsToOrganizations({ apply = false } = {}) {
  return tenantContext.runAsSystem(async () => {
    const School = mongoose.connection.collection('schools');
    const Orgs = Organization.collection;
    const schools = await School.find({}).toArray();

    let inserted = 0;
    let present = 0;
    const problems = [];

    for (const s of schools) {
      const existing = await Orgs.findOne({ _id: s._id });
      if (existing) {
        present += 1;
      } else if (apply) {
        const doc = { ...s, type: 'School' };
        // eslint-disable-next-line no-await-in-loop
        await Orgs.insertOne(doc);
        inserted += 1;
      } else {
        inserted += 1; // dry run: counts what would be inserted
      }
    }

    if (apply) {
      for (const s of schools) {
        // eslint-disable-next-line no-await-in-loop
        const copy = await Orgs.findOne({ _id: s._id });
        if (!copy) {
          problems.push(`missing copy for school ${s._id}`);
          continue;
        }
        for (const f of CHECK_FIELDS) {
          if (String(copy[f]) !== String(s[f])) problems.push(`${s._id}.${f} differs`);
        }
      }
      // Every school has its organization (a school later marked "Other"
      // still counts: it keeps the same _id).
      const total = await Orgs.countDocuments({ _id: { $in: schools.map((s) => s._id) } });
      if (total < schools.length) problems.push(`count ${total} < ${schools.length}`);
    }

    return { schools: schools.length, inserted, alreadyPresent: present, applied: apply, problems };
  });
}

if (process.argv[1] && process.argv[1].endsWith('schoolsToOrganizations.js')) {
  await import('dotenv/config');
  await mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/awabus');
  const apply = process.argv.includes('--apply');
  const result = await schoolsToOrganizations({ apply });
  console.log(JSON.stringify(result, null, 2));
  await mongoose.disconnect();
  process.exit(result.problems.length ? 1 : 0);
}
