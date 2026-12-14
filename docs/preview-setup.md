# Trying the organization upgrade on a preview (mckay branch)

These steps give the `mckay` branch its own copy of the system with its own test
database, so nothing touches the live site, the live database, real parents or
real drivers. You enter every password and connection string yourself; none of
them go into the code or into chat.

The admin portal on Vercel is only the website. It needs an API server behind
it. If you only open a Vercel preview of `mckay`, it talks to the live API, which
does not have the new screens yet. So there are three parts: a test database, a
preview API, and the Vercel preview pointed at that API.

## Keep the live system safe (read first)

The preview shares your Atlas, Render, Vercel, GitHub and Expo accounts with the
live system. Everything below only ADDS new things next to the live ones. The
rule is simple: **create new, never edit existing.**

| Account | Live (do not touch) | Preview (new, separate) |
|---|---|---|
| GitHub | `main` branch | `mckay` branch |
| Atlas | the live database and its user; Network Access | a new database `awabus-preview` and a new user that can only reach it |
| Render | the live web service (awabus.onrender.com), its settings, env vars and any Environment Group it uses | a NEW web service on the `mckay` branch with its own env vars |
| Vercel | Production env vars, Production Branch (`main`), Domains, promoting to Production | one new env var scoped to Preview and the `mckay` branch only |
| Expo | the `preview` and `production` build profiles and channels, which point at the live API | the new `upgrade-test` build profile and channel |

Do not:
- change the branch, env vars or settings of the existing Render service;
- edit or delete any existing Vercel env var, even one that also applies to
  Preview (add a new, branch-specific one instead; it wins for `mckay` only);
- click **Promote to Production** on a `mckay` deployment, or change the
  Production Branch in Vercel;
- edit the existing Atlas database user, or reuse the live connection string;
- run `eas update --channel preview` or `--channel production` from `mckay`
  (that could send test code to live drivers' phones);
- merge `mckay` into `main` until you have decided to go live.

If you only ever create new things and leave existing ones alone, the live
system keeps running exactly as it does now.

## 1. Test database (MongoDB Atlas)

1. In Atlas, open your project and go to **Database Access**. Click **Add New
   Database User** (do not edit an existing user). Name it, for example,
   `awabus-preview`, with a new password. Under **Database User Privileges**,
   choose **Specific Privileges**, then `readWrite` on database `awabus-preview`
   only. This user cannot read or change the live database even by mistake.
2. Leave **Network Access** as it is. Render already reaches Atlas for the live
   service, so the preview service can too.
3. Build the connection string from **Connect > Drivers**, then put in the new
   user and password, and add the database name `awabus-preview` right after
   `.mongodb.net/`, for example
   `mongodb+srv://awabus-preview:<password>@<cluster>.mongodb.net/awabus-preview?retryWrites=true&w=majority`.
   This is your **preview MONGO_URI**. Keep it to yourself.

The database name must contain `preview`: the sample data refuses any other
name. Without a name, MongoDB uses one called `test`, which is refused too.

## 2. Preview API (Render)

1. In Render, choose **New > Web Service** (a new service; do not open the
   live one). Pick the `itsawabus/awabus` repository and the **mckay** branch.
   Give it a different name, for example `awabus-preview`. Do not link any
   existing Environment Group to it.
2. Root directory `server`, build command `npm install`, start command
   `npm start`. The free plan is fine. Free services sleep when nobody uses
   them, so the first page after a while can take up to a minute to load.
3. Environment variables:
   - `MONGO_URI`: the preview MONGO_URI from step 1
   - `JWT_SECRET`: a new long random string (not the live one). You can make one
     with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`
   - `NODE_ENV`: `production`
   - `PARENT_ALERTS`: `false`
   - `CLIENT_URL`: the Vercel branch address from step 3, for example
     `https://awabus-7919-git-mckay-awabus.vercel.app`
   - `SEED_SAMPLE_ON_START`: `true` (loads the sample data, see step 4)
   - `SEED_SAMPLE_PASSWORD`: a password you choose for all the sample accounts.
     It needs 8 or more characters with upper and lower case letters, a number
     and a symbol, for example `Preview#2026go`.
   - Leave every `ARKESEL_...`, `VOICE_...` and `SERVER_PUBLIC_URL` value empty
     and do not copy env vars from the live service, so no real texts or calls go
     out and Arkesel keeps sending call results to the live service only.
   - Leave `TRIP_SIMULATOR` unset.
   - Optional, for stop audio (phase 2): `CLOUDINARY_URL` from a Cloudinary
     account of your own, in the form `cloudinary://<key>:<secret>@<cloud name>`.
     Set it only on this preview service. Without it the preview still works,
     but recording or uploading a stop's audio says storage is off and every
     stop rings with the generic sound. Use a separate Cloudinary account or
     folder from anything live; recordings go to `awabus/stop-audio`.
4. Deploy, then copy the service address, for example
   `https://awabus-preview.onrender.com`.

## 3. Vercel preview of the admin portal

1. In Vercel, open the AwaBus admin project, **Settings > Environment Variables**.
2. Click **Add New** (do not edit an existing variable, even one called
   `VITE_API_URL`). Key `VITE_API_URL`, value
   `https://awabus-preview.onrender.com/api` (your address from step 2, with
   `/api` on the end). Environments: untick **Production** and **Development**,
   tick **Preview** only, and in the branch box type `mckay`. Save.
3. Open **Deployments**, find the latest deployment whose branch is `mckay`,
   open its menu and choose **Redeploy**. Check the dialog says Preview, not
   Production. Never choose **Promote to Production** on it.
4. The branch address stays the same for every new push to `mckay`. It is most
   likely the one below; check it under Deployments, on any `mckay` deployment,
   in its list of domains:
   `https://awabus-7919-git-mckay-awabus.vercel.app`. Put that exact address in
   `CLIENT_URL` on Render if you have not already.

## 4. Sample data (loads by itself)

With `SEED_SAMPLE_ON_START=true`, the preview API fills the test database with
sample data the first time it starts. You do not run anything.

To check it worked, open the Render service, go to **Logs**, and look for
`[sample] Sample data loaded (7 accounts).` If you see `[sample] Skipped:`, the
rest of that line says why (for example, the database name has no `preview` in it).

It is safe to leave the setting on. The sample only goes into a database
whose name contains preview or sample AND that has no schools, admins or
drivers, so it never adds anything twice. The live service never has
`SEED_SAMPLE_ON_START` set, so it never even checks.

**What is in it** (all made up, emails end in `.test`):

| Site | Type | What you will find |
|---|---|---|
| Legon Hills School | School | 1 route with 3 stops, 1 bus, 2 drivers, 3 students and parents |
| Achimota Basic | School | 1 route with 2 stops, 1 bus, 1 driver, 1 student |
| Ghana Revenue Authority (GRA) | Other organization | 3 areas (Kasoa, Madina, Dome) with their stops, 1 staff bus |

Two people show how one person can hold several accounts: Yaw Darko drives for
both schools, and Abena Owusu drives for Legon Hills and is also the GRA admin
(which gives her the Admin, Driver and Rep roles there).

**Sample sign-ins.** All of them use the `SEED_SAMPLE_PASSWORD` you chose.

| Sign in with | Who | Where |
|---|---|---|
| `super@awabus.test` | Super Admin | Admin portal: Platform, My sites, People & Accounts |
| `kwesi.boateng@legonhills.test` | School admin, Legon Hills School | Admin portal |
| `akua.asante@achimota.test` | School admin, Achimota Basic | Admin portal |
| `abena.owusu@mail.test` | Admin of GRA | Admin portal |
| `0244100011` (Yaw Darko) | Driver | Driver app |
| `0244100012` (Abena Owusu) | Driver | Driver app |

**Starting over.** To get fresh sample data, delete the `awabus-preview`
database in Atlas (Browse Collections, then the bin icon next to the database
name) and restart the Render service. Only ever do this to the preview
database.

**Without Render.** You can also load the same sample from your own computer,
in the `server` folder of the `mckay` branch:

```
npm install
MONGO_URI='<preview MONGO_URI>' SEED_SAMPLE_PASSWORD='<a password you choose>' node src/scripts/seedSample.js
```

On Windows PowerShell, set the two values first with
`$env:MONGO_URI='...'` and `$env:SEED_SAMPLE_PASSWORD='...'`, then run
`node src/scripts/seedSample.js`.

## 5. Driver app

Phase 1 does not change the driver app, so there is nothing to build yet. When
a later phase does:

- Build with the **upgrade-test** profile only:
  `eas build --profile upgrade-test --platform android` from the `mckay`
  branch. It points at `https://awabus-preview.onrender.com/api`; if your
  preview service has another address, change that one line in
  `driver/eas.json` first.
- Do not use the `preview` profile for tests: it points at the live API.
- Do not run `eas update` on the `preview` or `production` channels from
  `mckay`. If you need an over-the-air update for the test app, use
  `--channel upgrade-test`.
- The test APK replaces the live app if installed on the same phone, so use a
  spare phone for testing.

## Running the upgrade on the live database (later, when you decide)

Only after you approve merging into `main`. In the `server` folder, with the
live `MONGO_URI` set on your own machine:

```
node src/migrations/phase1Foundations.js          # dry run, writes nothing, prints a report
node src/migrations/phase1Foundations.js --apply  # writes the new records
```

It only adds records (organizations, people, accounts). It never changes or
deletes a school, admin or driver, and it is safe to run again.

What changes on the live server once `mckay` is merged into `main`:
- Sign-in, school screens, trips, calls and texts work as before.
- New collections (organizations, people, accounts) are created and kept up to
  date whenever a school, admin or driver is saved. If that update ever fails,
  it is logged and the save still goes through.
- Phase 2: on start, the server gives each existing stop a fixed id (it adds
  the id and keeps everything else). Stop audio needs `CLOUDINARY_URL` on the
  live service before admins can record; until then stops ring as today.
- The sample data never loads: it needs `SEED_SAMPLE_ON_START=true` (never set
  it on the live service), a database named preview or sample, and an empty
  database. Any one of these is enough to stop it.
- The backfill above only runs when you run it by hand.
