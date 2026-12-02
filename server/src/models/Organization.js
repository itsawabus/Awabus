import mongoose from 'mongoose';
import { normalizePhones } from '../plugins/normalizePhones.js';

// Every organization on the platform is a tenant with its own record: schools
// and other organizations alike. Each one is independent. Tenant-owned records
// point here through their `school` field, which keeps its name so the existing
// tenantScope plugin keeps working unchanged.
//
// Schools are copied here from the School collection with the same _id by
// migrations/schoolsToOrganizations.js, so existing references stay valid.
const organizationSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['School', 'Other'], required: true, default: 'School' },
    name: { type: String, required: true, trim: true },
    // Short code, also the username ending, e.g. "SCH-001" or "GRA".
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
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

organizationSchema.plugin(normalizePhones, { paths: ['contactPhone'] });
export default mongoose.model('Organization', organizationSchema, 'organizations');
