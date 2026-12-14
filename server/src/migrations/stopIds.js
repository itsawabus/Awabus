import mongoose from 'mongoose';
import Route from '../models/Route.js';

/**
 * Stops used to be saved without an _id. Each stop now has one, so it keeps
 * its identity (and later its audio and personnel) when it is renamed or
 * moved. This gives every stop that has none a fixed _id and version 1,
 * leaving its name, order and position as they are.
 *
 * Safe to run on every start: it only touches routes with a stop that has no _id.
 */
export async function giveStopsIds() {
  const routes = await Route.collection.find({ stops: { $elemMatch: { _id: { $exists: false } } } }, { projection: { stops: 1 } }).toArray();
  for (const r of routes) {
    const stops = r.stops.map((s) => (s._id ? s : { _id: new mongoose.Types.ObjectId(), version: 1, ...s }));
    // Only write if the stops are still the ones read, so a save in between is never overwritten.
    // eslint-disable-next-line no-await-in-loop
    await Route.collection.updateOne({ _id: r._id, stops: r.stops }, { $set: { stops } });
  }
  if (routes.length) console.log(`[migrate] Gave stop ids to ${routes.length} route(s)`);
  return routes.length;
}
