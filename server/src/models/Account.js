import mongoose from 'mongoose';

// A sign-in for one person in one organization, with its own roles.
//
// Phase 1 (now): every existing Admin and Driver gets an Account that points
// back at it through `legacy`. Sign-in still happens through Admin (email) and
// Driver (phone) exactly as before; nothing reads Account to let anyone in.
// Later phases add the username and password here and move sign-in over.
export const ACCOUNT_ROLES = [
  'superadmin', // platform operator, no organization
  'admin', // organization manager (admin portal)
  'driver', // drives a bus (driver app)
  'rep', // manages trips on the bus; for Other organizations the admin is the rep
  'areaRep', // personnel appointed by the Super Admin to manage one area
  'assistant', // helps on the bus
  'personnel', // passenger of an Other organization
];

const accountSchema = new mongoose.Schema(
  {
    person: { type: mongoose.Schema.Types.ObjectId, ref: 'Person', required: true, index: true },
    // null only for the Super Admin, who sits above every organization.
    organization: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      default: null,
      index: true,
      required: function requiredOrg() {
        return !this.roles?.includes('superadmin');
      },
    },
    roles: {
      type: [{ type: String, enum: ACCOUNT_ROLES }],
      validate: { validator: (v) => Array.isArray(v) && v.length > 0, message: 'An account needs at least one role' },
    },
    // For area reps: the area (Route) they look after.
    area: { type: mongoose.Schema.Types.ObjectId, ref: 'Route', default: null },
    // Full username including the organization ending, e.g. "kofi.gra".
    // Empty until the username sign-in phase; unique once set.
    username: { type: String, trim: true, lowercase: true, default: null },
    status: { type: String, enum: ['Active', 'Disabled'], default: 'Active' },
    // The record this account was made from, and which still signs in today.
    legacy: {
      model: { type: String, enum: ['Admin', 'Driver', null], default: null },
      id: { type: mongoose.Schema.Types.ObjectId, default: null },
    },
  },
  { timestamps: true }
);

accountSchema.index({ username: 1 }, { unique: true, partialFilterExpression: { username: { $type: 'string' } } });
accountSchema.index(
  { 'legacy.model': 1, 'legacy.id': 1 },
  { unique: true, partialFilterExpression: { 'legacy.id': { $type: 'objectId' } } }
);

accountSchema.methods.hasRole = function hasRole(role) {
  return this.roles.includes(role);
};

/** How this account signs in today, for screens. */
accountSchema.virtual('signInWith').get(function signInWith() {
  if (this.username) return 'username';
  if (this.legacy?.model === 'Admin') return 'email';
  if (this.legacy?.model === 'Driver') return 'phone';
  return 'none';
});

accountSchema.set('toJSON', { virtuals: true });
accountSchema.set('toObject', { virtuals: true });

export default mongoose.model('Account', accountSchema);
