import mongoose from 'mongoose';
import { normalizePhones } from '../plugins/normalizePhones.js';
import { orgCodeProblem, usernameEnding } from '../utils/orgCode.js';
import { ORG_TYPES, labelsFor } from '../utils/orgLabels.js';

// Every organization on the platform is a tenant with its own record: schools
// and other organizations alike. Each one is independent. Tenant-owned records
// point here through their `school` field, which keeps its name so the existing
// tenantScope plugin keeps working unchanged.
//
// Schools are copied here from the School collection with the same _id by
// migrations/schoolsToOrganizations.js, so existing references stay valid.
//
// While the upgrade is in progress the School collection is still what the
// running app reads for every tenant (sign-in status checks, location, etc).
// services/identity.js copies School changes here, so the two never drift.
// Only `type` lives here alone: the copy never overwrites it.
const organizationSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ORG_TYPES, required: true, default: 'School' },
    name: { type: String, required: true, trim: true },
    // Short code, also the username ending, e.g. "SCH-001" or "GRA".
    code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      validate: {
        validator: (v) => orgCodeProblem(v) === null,
        message: (props) => orgCodeProblem(props.value),
      },
    },
    address: { type: String, trim: true },
    contactEmail: { type: String, trim: true, lowercase: true },
    contactPhone: { type: String, trim: true },
    logoUrl: { type: String, default: '' },
    timezone: { type: String, default: 'Africa/Accra' },
    gpsAddress: { type: String, trim: true, default: '' },
    lat: { type: Number, default: null },
    lng: { type: Number, default: null },
    arrivalRadius: { type: Number, default: 150 },
    autoAtSchool: { type: Boolean, default: true },
    status: { type: String, enum: ['Active', 'Suspended', 'Inactive'], default: 'Active' },
  },
  { timestamps: true }
);

organizationSchema.virtual('usernameEnding').get(function ending() {
  return usernameEnding(this.code);
});

organizationSchema.virtual('labels').get(function labels() {
  return labelsFor(this.type);
});

organizationSchema.index({ type: 1, status: 1 });
organizationSchema.set('toJSON', { virtuals: true });
organizationSchema.set('toObject', { virtuals: true });

organizationSchema.plugin(normalizePhones, { paths: ['contactPhone'] });
export default mongoose.model('Organization', organizationSchema, 'organizations');
