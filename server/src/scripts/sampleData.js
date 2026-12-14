// Made-up sample data for a test database: two schools, one Other
// organization (Ghana Revenue Authority) with its areas and stops, admins,
// drivers, buses and a few students. All names, emails and numbers are
// invented (emails end in .test). Every sample account gets `password`.
//
// Used by scripts/seedSample.js (run by hand) and by the API itself on start
// when SEED_SAMPLE_ON_START=true (see index.js). Both only ever write into an
// EMPTY database whose name contains preview or sample.
import mongoose from 'mongoose';
import School from '../models/School.js';
import Organization from '../models/Organization.js';
import Admin from '../models/Admin.js';
import Driver from '../models/Driver.js';
import Bus from '../models/Bus.js';
import Route from '../models/Route.js';
import Guardian from '../models/Guardian.js';
import Student from '../models/Student.js';
import StopSuggestion from '../models/StopSuggestion.js';
import { tenantContext } from '../utils/tenantContext.js';
import { checkPasswordStrength } from '../utils/password.js';
import { refreshAdminRoles } from '../services/identity.js';
import { phase1Foundations } from '../migrations/phase1Foundations.js';

// Only names that say preview or sample. "test" is left out on purpose: it
// is the name MongoDB gives a database when the connection string names none,
// so a live database could be called that.
export const TEST_DB_PATTERN = /(preview|sample)/i;

export const SAMPLE_SIGN_INS = [
  { who: 'Super Admin (Platform, My sites, People & Accounts)', signIn: 'super@awabus.test' },
  { who: 'School admin, Legon Hills School', signIn: 'kwesi.boateng@legonhills.test' },
  { who: 'School admin, Achimota Basic', signIn: 'akua.asante@achimota.test' },
  { who: 'Admin of Ghana Revenue Authority (Other organization)', signIn: 'abena.owusu@mail.test' },
  { who: 'Driver app, Legon Hills and Achimota', signIn: '0244100011' },
];

const ORGS = [
  {
    name: 'Legon Hills School',
    code: 'LEGON-HILLS',
    type: 'School',
    lat: 5.6502,
    lng: -0.1869,
    admin: { name: 'Kwesi Boateng', email: 'kwesi.boateng@legonhills.test', phone: '0244100001' },
    drivers: [
      { firstName: 'Yaw', lastName: 'Darko', phone: '0244100011', email: 'yaw.darko@mail.test', licenseNumber: 'GH-DL-1001' },
      { firstName: 'Abena', lastName: 'Owusu', phone: '0244100012', email: 'abena.owusu@mail.test', licenseNumber: 'GH-DL-1002' },
    ],
    route: {
      routeId: 'RT-001',
      name: 'East Legon - Madina',
      stops: [
        ['American House', 5.6365, -0.1625],
        ['Okponglo junction', 5.6431, -0.1789],
        ['Madina zongo junction', 5.6719, -0.1665],
      ],
    },
    bus: { plateNumber: 'GR-1001-24', name: 'Bus A', capacity: 30 },
    students: [
      ['Kofi', 'Mensah', 'Primary 3', 'Akosua', 'Mensah', '0244200001'],
      ['Esi', 'Appiah', 'Primary 5', 'Kojo', 'Appiah', '0244200002'],
      ['Nana', 'Addo', 'JHS 1', 'Adwoa', 'Addo', '0244200003'],
    ],
  },
  {
    name: 'Achimota Basic',
    code: 'ACHIMOTA-BASIC',
    type: 'School',
    lat: 5.6145,
    lng: -0.2286,
    admin: { name: 'Akua Asante', email: 'akua.asante@achimota.test', phone: '0244100002' },
    // Yaw Darko also drives here: one person, two driver accounts.
    drivers: [{ firstName: 'Yaw', lastName: 'Darko', phone: '0244100011', email: 'yaw.darko@mail.test', licenseNumber: 'GH-DL-1001' }],
    route: {
      routeId: 'RT-001',
      name: 'Achimota - Dome',
      stops: [
        ['Achimota mall', 5.6219, -0.2246],
        ['Dome market', 5.6503, -0.2366],
      ],
    },
    bus: { plateNumber: 'GR-2002-24', name: 'Blue bus', capacity: 24 },
    students: [['Ama', 'Badu', 'Primary 2', 'Kwame', 'Badu', '0244200004']],
  },
  {
    name: 'Ghana Revenue Authority',
    code: 'GRA',
    type: 'Other',
    lat: 5.5600,
    lng: -0.2057,
    // Abena Owusu drives for Legon Hills and is also the GRA admin (and so its
    // rep and a driver): one person, accounts in two organizations.
    admin: { name: 'Abena Owusu', email: 'abena.owusu@mail.test', phone: '0244100012' },
    drivers: [],
    route: {
      routeId: 'AR-001',
      name: 'Kasoa area',
      stops: [
        ['Mallam junction', 5.5701, -0.2829],
        ['Bortianor junction', 5.5307, -0.3271],
        ['Kasoa tollbooth', 5.5277, -0.4093],
      ],
    },
    bus: { plateNumber: 'GR-3003-24', name: 'Staff bus 1', capacity: 40 },
    // More areas (an area is a route with its stops).
    extraRoutes: [
      {
        routeId: 'AR-002',
        name: 'Madina area',
        stops: [
          ['Madina zongo junction', 5.6719, -0.1665],
          ['Adenta barrier', 5.7043, -0.1662],
        ],
      },
      {
        routeId: 'AR-003',
        name: 'Dome area',
        stops: [
          ['Dome market', 5.6503, -0.2366],
          ['Kwabenya junction', 5.6747, -0.2441],
        ],
      },
    ],
    // Stops personnel suggested, waiting for the admin.
    suggestions: [
      ['Weija junction', 5.5600, -0.3360, 'Kasoa area', 'Efua Mensah'],
      ['Ashaley Botwe', 5.6590, -0.1450, 'Madina area', 'Kojo Asare'],
    ],
    students: [],
  },
];


/**
 * Fills the connected database with the sample. Returns { seeded: true } or
 * { seeded: false, reason } without writing anything.
 */
export async function seedSampleData({ password, log = console.log } = {}) {
  const dbName = mongoose.connection.name || '';
  if (!TEST_DB_PATTERN.test(dbName)) {
    return { seeded: false, reason: `database "${dbName}" is not a preview database (its name must contain preview or sample)` };
  }
  const weak = checkPasswordStrength(password, {});
  if (weak) return { seeded: false, reason: `SEED_SAMPLE_PASSWORD is too weak: ${weak}` };
  const hasData = await tenantContext.runAsSystem(async () => Boolean((await School.exists({})) || (await Admin.exists({})) || (await Driver.exists({}))));
  if (hasData) {
    return { seeded: false, reason: 'the database already has data, so nothing was added' };
  }

  await tenantContext.runAsSystem(async () => {

    await Admin.create({ school: null, name: 'Ama Sample', email: 'super@awabus.test', phone: '0244100000', password, role: 'superadmin' });

    for (const o of ORGS) {
      const school = await School.create({ name: o.name, code: o.code, contactEmail: o.admin.email, contactPhone: o.admin.phone, lat: o.lat, lng: o.lng });
      if (o.type !== 'School') await Organization.updateOne({ _id: school._id }, { $set: { type: o.type } });

      await Admin.create({ school: school._id, ...o.admin, password, role: 'admin' });
      if (o.type !== 'School') await refreshAdminRoles(school._id);

      const drivers = [];
      for (const d of o.drivers) drivers.push(await Driver.create({ school: school._id, ...d, password }));

      const route = await Route.create({
        school: school._id,
        routeId: o.route.routeId,
        name: o.route.name,
        stops: o.route.stops.map(([name, lat, lng], i) => ({ name, order: i + 1, lat, lng })),
        assignedDriver: drivers[0]?._id || null,
        morningStartTime: '06:30',
        eveningStartTime: '15:00',
      });
      const bus = await Bus.create({ school: school._id, ...o.bus, assignedRoute: route._id, assignedDriver: drivers[0]?._id || null, status: 'Active' });
      route.assignedBus = bus._id;
      if (drivers[0]) {
        drivers[0].assignedBus = bus._id;
        drivers[0].assignedRoute = route._id;
        await drivers[0].save();
      }

      let n = 1;
      for (const [first, last, grade, gFirst, gLast, gPhone] of o.students) {
        const g = await Guardian.create({ school: school._id, firstName: gFirst, lastName: gLast, phone: gPhone, relation: 'Mother' });
        const st = await Student.create({
          school: school._id,
          studentCode: `ST-2026-${String(n++).padStart(3, '0')}`,
          firstName: first,
          lastName: last,
          classGrade: grade,
          primaryGuardian: g._id,
          route: route._id,
          bus: bus._id,
          pickupPoint: o.route.stops[0][0],
          dropoffPoint: o.route.stops[0][0],
          lat: o.route.stops[0][1],
          lng: o.route.stops[0][2],
        });
        route.students.push(st._id);
      }
      await route.save();
      const areas = { [route.name]: route._id };
      for (const r of o.extraRoutes || []) {
        areas[r.name] = (await Route.create({
          school: school._id,
          routeId: r.routeId,
          name: r.name,
          stops: r.stops.map(([name, lat, lng], i) => ({ name, order: i + 1, lat, lng })),
          morningStartTime: '06:30',
          eveningStartTime: '16:30',
        }))._id;
      }
      for (const [name, lat, lng, area, by] of o.suggestions || []) {
        await StopSuggestion.create({ school: school._id, route: areas[area], name, lat, lng, suggestedByName: by });
      }
      log(`Created ${o.type === 'School' ? 'school' : 'organization'} ${o.name} (${o.code})`);
    }
  });


  const report = await phase1Foundations({ apply: true });
  return { seeded: true, people: report.people, accounts: report.accounts, problems: report.problems };
}
