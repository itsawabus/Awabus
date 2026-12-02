// Fills an EMPTY test database with made-up sample data, so the admin portal
// can be tried out (for example on a Vercel preview with its own database).
//
//   MONGO_URI=<test database> SEED_SAMPLE_PASSWORD='<a password>' node src/scripts/seedSample.js
//
// Safety: it refuses to run unless the database name contains "test",
// "sample", "preview", "dev" or "local", and it refuses if the database
// already has schools in it. Every sample account gets SEED_SAMPLE_PASSWORD.
// All names, emails and phone numbers are invented (emails end in .test).
import 'dotenv/config';
import mongoose from 'mongoose';
import School from '../models/School.js';
import Organization from '../models/Organization.js';
import Admin from '../models/Admin.js';
import Driver from '../models/Driver.js';
import Bus from '../models/Bus.js';
import Route from '../models/Route.js';
import Guardian from '../models/Guardian.js';
import Student from '../models/Student.js';
import { tenantContext } from '../utils/tenantContext.js';
import { checkPasswordStrength } from '../utils/password.js';
import { refreshAdminRoles } from '../services/identity.js';
import { phase1Foundations } from '../migrations/phase1Foundations.js';

const uri = (process.env.MONGO_URI || '').trim();
const password = (process.env.SEED_SAMPLE_PASSWORD || '').trim();
if (!uri || !password) {
  console.error('Set MONGO_URI (a test database) and SEED_SAMPLE_PASSWORD. See the top of this script.');
  process.exit(1);
}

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
    students: [],
  },
];

async function run() {
  const dbName = new URL(uri.replace(/^mongodb(\+srv)?:/, 'http:')).pathname.replace('/', '') || 'test';
  if (!/(test|sample|preview|dev|local)/i.test(dbName)) {
    console.error(`Refusing: the database name "${dbName}" does not look like a test database.`);
    console.error('Use a name containing test, sample, preview, dev or local, e.g. awabus-preview.');
    process.exit(1);
  }
  const weak = checkPasswordStrength(password, {});
  if (weak) {
    console.error(`SEED_SAMPLE_PASSWORD is too weak: ${weak}`);
    process.exit(1);
  }

  await mongoose.connect(uri);
  await tenantContext.runAsSystem(async () => {
    if (await School.exists({})) {
      console.error('Refusing: this database already has schools. Sample data only goes into an empty database.');
      process.exit(1);
    }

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
      console.log(`Created ${o.type === 'School' ? 'school' : 'organization'} ${o.name} (${o.code})`);
    }
  });

  // Same repair pass as on a real database, so the sample shows its report.
  const report = await phase1Foundations({ apply: true });
  console.log(JSON.stringify({ people: report.people, accounts: report.accounts, problems: report.problems }, null, 2));
  console.log('\nSign in at /sign-in with super@awabus.test (Platform) or kwesi.boateng@legonhills.test (school admin),');
  console.log('using SEED_SAMPLE_PASSWORD. Drivers sign in to the app with their phone, e.g. 0244100011.');
  await mongoose.disconnect();
}

run().catch(async (err) => {
  console.error('Sample seed failed:', err.message);
  await mongoose.disconnect();
  process.exit(1);
});
