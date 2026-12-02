// Copies School, Admin and Driver changes into the new Organization, Person
// and Account records (services/identity.js). A failure here is logged and
// never stops the save it follows: the app keeps working on the old records,
// and migrations/phase1Foundations.js can repair anything missed.
import { mirrorSchool, syncLegacy, removeLegacy } from '../services/identity.js';
import { tenantContext } from '../utils/tenantContext.js';

const log = (kind, err) => console.error(`[identity] ${kind} sync failed: ${err?.message || err}`);

export function identitySync(schema, { kind }) {
  const sync = async (Model, id) => {
    try {
      await tenantContext.runAsSystem(async () => {
        const fresh = await Model.findById(id).setOptions({ skipTenantScope: true }).lean();
        if (!fresh) return;
        if (kind === 'School') await mirrorSchool(fresh);
        else await syncLegacy(kind, fresh);
      });
    } catch (err) {
      log(kind, err);
    }
  };
  const remove = async (id) => {
    if (kind === 'School') return; // schools are suspended, never deleted
    try {
      await removeLegacy(kind, id);
    } catch (err) {
      log(kind, err);
    }
  };

  schema.post('save', async function afterSave(doc) {
    // Saves inside a transaction are synced by the caller once it commits
    // (see createSchool), so a rolled-back write leaves nothing behind.
    if (doc.$session()) return;
    await sync(doc.constructor, doc._id);
  });

  schema.post('findOneAndUpdate', async function afterUpdate(res) {
    if (!res?._id || this.getOptions().session) return;
    await sync(this.model, res._id);
  });

  // School settings (location, status) are saved with updateOne. Driver and
  // Admin updateOne calls only touch sign-in times, so they are left out.
  if (kind === 'School') {
    schema.post('updateOne', { document: false, query: true }, async function afterUpdateOne() {
      const id = this.getFilter()?._id;
      if (id && !this.getOptions().session) await sync(this.model, id);
    });
  }

  schema.post('deleteOne', { document: true, query: false }, async (doc) => {
    await remove(doc._id);
  });

  schema.post('findOneAndDelete', async (doc) => {
    if (doc?._id) await remove(doc._id);
  });
}

export default identitySync;
