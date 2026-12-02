import mongoose from 'mongoose';
import { normalizePhones } from '../plugins/normalizePhones.js';

// One real individual. A person is known by their email and phone, which are
// used to verify them and to recover their accounts, never to sign in. One
// person can hold several accounts (models/Account.js), for example a driver
// account at a school and a personnel account at another organization.
//
// People belong to no single organization, so this model is not tenant-scoped.
// Read it through services/identity.js or the Platform screens only.
const personSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, trim: true, lowercase: true, default: null },
    phone: { type: String, trim: true, default: null },
    emailVerifiedAt: { type: Date, default: null },
    phoneVerifiedAt: { type: Date, default: null },
    // Personnel may add a second contact for account recovery (later phase).
    fallbackContact: {
      name: { type: String, trim: true, default: '' },
      phone: { type: String, trim: true, default: '' },
      email: { type: String, trim: true, lowercase: true, default: '' },
    },
  },
  { timestamps: true }
);

// Not unique: two staff can share an office phone, and the backfill reports
// those cases instead of failing. Lookups by either are still fast.
personSchema.index({ email: 1 }, { partialFilterExpression: { email: { $type: 'string' } } });
personSchema.index({ phone: 1 }, { partialFilterExpression: { phone: { $type: 'string' } } });

personSchema.plugin(normalizePhones, { paths: ['phone', 'fallbackContact.phone'] });
export default mongoose.model('Person', personSchema);
