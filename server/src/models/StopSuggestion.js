import mongoose from 'mongoose';
import { tenantScope } from '../plugins/tenantScope.js';

// A stop a personnel member could not find in their area's list and suggested
// instead: only a name and a position. The admin (or the Super Admin viewing
// the organization) approves it, which adds it to the area's stops straight
// away with no audio, or rejects it. Personnel send these from phase 3 on.
const stopSuggestionSchema = new mongoose.Schema(
  {
    school: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    route: { type: mongoose.Schema.Types.ObjectId, ref: 'Route', required: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    // Who suggested it (an Account; empty for suggestions made before accounts sign in).
    suggestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Account', default: null },
    suggestedByName: { type: String, trim: true, default: '' },
    status: { type: String, enum: ['Pending', 'Approved', 'Rejected'], default: 'Pending', index: true },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
    decidedAt: { type: Date, default: null },
    reason: { type: String, trim: true, default: '' },
    // The stop it became, once approved.
    stopId: { type: mongoose.Schema.Types.ObjectId, default: null },
  },
  { timestamps: true }
);

stopSuggestionSchema.index({ school: 1, status: 1, createdAt: -1 });
stopSuggestionSchema.plugin(tenantScope);

export default mongoose.model('StopSuggestion', stopSuggestionSchema);
