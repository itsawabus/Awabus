import asyncHandler from 'express-async-handler';
import mongoose from 'mongoose';
import School from '../models/School.js';
import Admin from '../models/Admin.js';
import Student from '../models/Student.js';
import Bus from '../models/Bus.js';
import Driver from '../models/Driver.js';
import RouteModel from '../models/Route.js';
import Trip from '../models/Trip.js';
import { tenantContext } from '../utils/tenantContext.js';
import { assertFormats } from '../utils/formats.js';
import { buildInsights, INSIGHT_RANGES } from '../services/platformInsights.js';
import { forgetSchoolStatus } from '../utils/access.js';
import { issueSetupCode } from '../utils/setupCode.js';
import Organization from '../models/Organization.js';
import Person from '../models/Person.js';
import Account from '../models/Account.js';
import { codeFromName, orgCodeProblem, usernameEnding, normalizeOrgCode } from '../utils/orgCode.js';
import { getPagination, buildPaginationMeta } from '../utils/pagination.js';
import { searchPattern } from '../utils/search.js';
import { mirrorSchool, syncLegacy } from '../services/identity.js';

// A short code from the school name, e.g. "Awabus Demo School" ->
// "AWABUS-DEMO-SCHOOL". It is also the organization's username ending.
const codeify = codeFromName;

// Organization type and username ending for each school id.
async function orgFacts() {
  const orgs = await asSystem(() => Organization.find({}).select('type code').lean());
  return new Map(orgs.map((o) => [String(o._id), { type: o.type, usernameEnding: usernameEnding(o.code) }]));
}

// Superadmin endpoints intentionally operate across all tenants, so every
// query here runs via runAsSystem. This is the deliberate cross-tenant path.
const asSystem = (fn) => tenantContext.runAsSystem(fn);

// @desc    Platform-wide analytics
// @route   GET /api/superadmin/analytics
// @access  Private (superadmin)
export const getAnalytics = asyncHandler(async (req, res) => {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const [totalSchools, activeSchools, totalAdmins, totalStudents, totalBuses, totalDrivers, totalRoutes, activeTrips, tripsToday] =
    await asSystem(() =>
      Promise.all([
        School.countDocuments({}),
        School.countDocuments({ status: 'Active' }),
        Admin.countDocuments({ role: 'admin' }),
        Student.countDocuments({}),
        Bus.countDocuments({}),
        Driver.countDocuments({}),
        RouteModel.countDocuments({}),
        Trip.countDocuments({ status: 'In Progress' }),
        Trip.countDocuments({ date: { $gte: startOfDay } }),
      ])
    );

  // Per-school breakdown for the table on the dashboard
  const schools = await asSystem(() => School.find({}).sort({ createdAt: -1 }).lean());

  const breakdown = await asSystem(() =>
    Promise.all(
      schools.map(async (school) => {
        const [students, buses, drivers, admins] = await Promise.all([
          Student.countDocuments({ school: school._id }),
          Bus.countDocuments({ school: school._id }),
          Driver.countDocuments({ school: school._id }),
          Admin.countDocuments({ school: school._id }),
        ]);
        return {
          id: school._id,
          name: school.name,
          code: school.code,
          status: school.status,
          createdAt: school.createdAt,
          students,
          buses,
          drivers,
          admins,
        };
      })
    )
  );

  res.json({
    success: true,
    stats: {
      totalSchools,
      activeSchools,
      totalAdmins,
      totalStudents,
      totalBuses,
      totalDrivers,
      totalRoutes,
      activeTrips,
      tripsToday,
    },
    schools: breakdown,
  });
});

// @desc    Platform insights: totals, trends, school comparison, needs-attention list
// @route   GET /api/superadmin/insights?days=30&school=<id>
// @access  Private (superadmin)
export const getInsights = asyncHandler(async (req, res) => {
  const days = INSIGHT_RANGES.includes(Number(req.query.days)) ? Number(req.query.days) : 30;
  const schoolId = mongoose.isValidObjectId(req.query.school) ? req.query.school : null;
  const [data, facts] = await Promise.all([asSystem(() => buildInsights({ days, schoolId })), orgFacts()]);
  data.schools = (data.schools || []).map((s) => ({ type: 'School', ...facts.get(String(s.id)), ...s }));
  res.json({ success: true, data });
});

// @desc    List all schools
// @route   GET /api/superadmin/schools
// @access  Private (superadmin)
export const listSchools = asyncHandler(async (req, res) => {
  const [schools, waiting] = await asSystem(() =>
    Promise.all([
      School.find({}).sort({ createdAt: -1 }).lean(),
      // Admins who have not chosen a password yet (still need their setup code).
      Admin.find({ role: 'admin', password: { $in: ['', null] } }).select('school').lean(),
    ])
  );
  const pending = new Set(waiting.map((a) => String(a.school)));
  const facts = await orgFacts();
  res.json({
    success: true,
    schools: schools.map((s) => ({ type: 'School', ...facts.get(String(s._id)), ...s, adminSetUp: !pending.has(String(s._id)) })),
  });
});

// @desc    Create a school together with its first admin
// @route   POST /api/superadmin/schools
// @access  Private (superadmin)
export const createSchool = asyncHandler(async (req, res) => {
  const { schoolName, adminName, adminEmail, adminPhone } = req.body;
  // School (default) or Other organization, e.g. the Ghana Revenue Authority.
  const type = req.body.type === 'Other' ? 'Other' : 'School';
  const kind = type === 'Other' ? 'Organization' : 'School';

  if (!schoolName || !adminName || !adminEmail || !adminPhone) {
    res.status(400);
    throw new Error(`${kind} name, admin name, admin email and admin phone are required`);
  }

  const email = adminEmail.toLowerCase().trim();
  assertFormats(res, { email });

  const existingAdmin = await asSystem(() => Admin.findOne({ email }));
  if (existingAdmin) {
    res.status(409);
    throw new Error('An account with that email already exists');
  }

  // Codes are unique across every organization, not only schools.
  const taken = async (c) =>
    Boolean((await asSystem(() => School.exists({ code: c }))) || (await asSystem(() => Organization.exists({ code: c }))));
  // The Super Admin may set the short code (the username ending, e.g. GRA);
  // otherwise one is made from the name.
  let code;
  if (String(req.body.code || '').trim()) {
    code = normalizeOrgCode(req.body.code);
    const problem = orgCodeProblem(code);
    if (problem) {
      res.status(400);
      throw new Error(problem);
    }
    if (await taken(code)) {
      res.status(409);
      throw new Error(`The short code ${code} is already used by another organization. Choose another.`);
    }
  } else {
    code = codeify(schoolName);
    if (await taken(code)) code = `${code.slice(0, 25)}-${Date.now().toString().slice(-4)}`;
    const codeProblem = orgCodeProblem(code);
    if (codeProblem) {
      res.status(400);
      throw new Error(`Could not make a short code from that name: ${codeProblem}`);
    }
  }

  const session = await mongoose.startSession();
  let school;
  let admin;
  let setup;

  try {
    await session.withTransaction(async () => {
      [school] = await asSystem(() =>
        School.create([{ name: schoolName.trim(), code, contactEmail: email, contactPhone: adminPhone.trim() }], {
          session,
        })
      );

      // No password is set here on purpose: the admin chooses their own on
      // first sign-in, which needs the setup code shown to the superadmin once.
      const draft = {};
      setup = issueSetupCode(draft);
      [admin] = await asSystem(() =>
        Admin.create(
          [
            {
              school: school._id,
              name: adminName.trim(),
              email,
              phone: adminPhone.trim(),
              role: 'admin',
              ...draft,
            },
          ],
          { session }
        )
      );
    });
  } finally {
    await session.endSession();
  }

  // Now that the school and its admin are committed, give them their
  // organization and account records. A failure here does not undo the
  // school; phase1Foundations.js fills in anything missed.
  try {
    await asSystem(async () => {
      await mirrorSchool(school.toObject());
      if (type === 'Other') await Organization.updateOne({ _id: school._id }, { $set: { type } });
      // For Other organizations the admin is also the driver and the rep.
      await syncLegacy('Admin', admin.toObject());
    });
  } catch (err) {
    console.error(`[identity] new school ${school._id}: ${err.message}`);
  }

  res.status(201).json({
    success: true,
    school: { ...school.toObject(), type, usernameEnding: usernameEnding(code), adminSetUp: false },
    admin: admin.toSafeObject(),
    ...setup,
  });
});

// @desc    New setup code for a school's admin who has not chosen a password yet
// @route   POST /api/superadmin/schools/:id/setup-code
// @access  Private (superadmin)
export const createAdminSetupCode = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    res.status(400);
    throw new Error('Invalid school id');
  }
  const admin = await asSystem(() =>
    Admin.findOne({ school: req.params.id, role: 'admin', password: { $in: ['', null] } }).sort({ createdAt: 1 })
  );
  if (!admin) {
    res.status(409);
    throw new Error('This school\'s admin has already set a password. If they forgot it, they can use "Forgot password" on the sign-in page.');
  }
  const setup = issueSetupCode(admin);
  await asSystem(() => admin.save());
  res.json({ success: true, admin: { name: admin.name, email: admin.email }, ...setup });
});

// @desc    Toggle a school's active status
// @route   PATCH /api/superadmin/schools/:id/status
// @access  Private (superadmin)
export const updateSchoolStatus = asyncHandler(async (req, res) => {
  const { status } = req.body;
  if (!['Active', 'Suspended'].includes(status)) {
    res.status(400);
    throw new Error('Status must be Active or Suspended');
  }

  const school = await asSystem(() =>
    School.findByIdAndUpdate(req.params.id, { status }, { new: true })
  );

  if (!school) {
    res.status(404);
    throw new Error('School not found');
  }
  forgetSchoolStatus(school._id); // takes effect on the school's next request

  res.json({ success: true, school });
});
// @desc    Every organization with its type, short code and username ending
// @route   GET /api/superadmin/organizations
// @access  Private (superadmin)
export const listOrganizations = asyncHandler(async (req, res) => {
  const [orgs, counts, schoolIds] = await asSystem(() =>
    Promise.all([
      Organization.find({}).sort({ createdAt: -1 }).lean(),
      Account.aggregate([{ $match: { organization: { $ne: null } } }, { $group: { _id: '$organization', n: { $sum: 1 } } }]),
      School.find({}).select('_id').lean(),
    ])
  );
  const accounts = new Map(counts.map((c) => [String(c._id), c.n]));
  const schools = new Set(schoolIds.map((s) => String(s._id)));
  res.json({
    success: true,
    organizations: orgs.map((o) => ({
      id: o._id,
      name: o.name,
      type: o.type,
      code: o.code,
      usernameEnding: usernameEnding(o.code),
      codeProblem: orgCodeProblem(o.code),
      status: o.status,
      accounts: accounts.get(String(o._id)) || 0,
      linkedToSchool: schools.has(String(o._id)),
      createdAt: o.createdAt,
    })),
    missingFromOrganizations: [...schools].filter((id) => !orgs.some((o) => String(o._id) === id)).length,
  });
});

// @desc    People and their accounts across all organizations
// @route   GET /api/superadmin/people?search=&role=&page=&limit=
// @access  Private (superadmin)
export const listPeople = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query, 20);
  const filter = {};
  const q = searchPattern(req.query.search);
  if (q) filter.$or = [{ name: { $regex: q, $options: 'i' } }, { email: { $regex: q, $options: 'i' } }, { phone: { $regex: q } }];
  if (req.query.role) {
    const ids = await asSystem(() => Account.distinct('person', { roles: String(req.query.role) }));
    filter._id = { $in: ids };
  }

  const [total, people, summary] = await asSystem(() =>
    Promise.all([
      Person.countDocuments(filter),
      Person.find(filter).sort({ name: 1 }).skip(skip).limit(limit).lean(),
      Promise.all([
        Person.countDocuments({}),
        Account.countDocuments({}),
        Account.aggregate([{ $group: { _id: '$person', n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } }, { $count: 'n' }]),
        Account.aggregate([{ $unwind: '$roles' }, { $group: { _id: '$roles', n: { $sum: 1 } } }]),
      ]),
    ])
  );

  const accounts = await asSystem(() =>
    Account.find({ person: { $in: people.map((p) => p._id) } })
      .populate('organization', 'name type code')
      .sort({ createdAt: 1 })
      .lean()
  );
  const byPerson = new Map();
  for (const a of accounts) {
    const key = String(a.person);
    if (!byPerson.has(key)) byPerson.set(key, []);
    byPerson.get(key).push({
      id: a._id,
      roles: a.roles,
      status: a.status,
      username: a.username,
      signInWith: a.username ? 'username' : a.legacy?.model === 'Admin' ? 'email' : a.legacy?.model === 'Driver' ? 'phone' : 'none',
      organization: a.organization
        ? { id: a.organization._id, name: a.organization.name, type: a.organization.type, usernameEnding: usernameEnding(a.organization.code) }
        : null,
    });
  }

  const [people_, accounts_, multi, roleCounts] = summary;
  res.json({
    success: true,
    summary: {
      people: people_,
      accounts: accounts_,
      withSeveralAccounts: multi[0]?.n || 0,
      roles: Object.fromEntries(roleCounts.map((r) => [r._id, r.n])),
    },
    people: people.map((p) => ({
      id: p._id,
      name: p.name,
      email: p.email,
      phone: p.phone,
      accounts: byPerson.get(String(p._id)) || [],
    })),
    pagination: buildPaginationMeta(total, page, limit),
  });
});
