# Trying the organization upgrade on a preview (mckay branch)

These steps give the `mckay` branch its own copy of the system with its own test
database, so nothing touches the live site, the live database, real parents or
real drivers. You enter every password and connection string yourself; none of
them go into the code or into chat.

The admin portal on Vercel is only the website. It needs an API server behind
it. If you only open a Vercel preview of `mckay`, it talks to the live API, which
does not have the new screens yet. So there are three parts: a test database, a
preview API, and the Vercel preview pointed at that API.

## 1. Test database (MongoDB Atlas)

1. In Atlas, open your cluster and go to **Database Access**. Add a new database
   user, for example `awabus-preview`, with a new password. Under privileges,
   give it read and write on one database only: `awabus-preview`.
2. Copy your usual connection string and change two things: the user and
   password become the new ones, and the database name at the end becomes
   `awabus-preview`. This is your **preview MONGO_URI**. Keep it to yourself.

The database name must contain `preview` (or `test`), because the sample data
script refuses to run on anything else.

## 2. Preview API (Render)

1. In Render, choose **New > Web Service**, pick the `itsawabus/awabus`
   repository and the **mckay** branch.
2. Root directory `server`, build command `npm install`, start command
   `npm start`. The free plan is fine.
3. Environment variables:
   - `MONGO_URI`: the preview MONGO_URI from step 1
   - `JWT_SECRET`: a new long random string (not the live one). You can make one
     with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`
   - `NODE_ENV`: `production`
   - `PARENT_ALERTS`: `false`
   - `CLIENT_URL`: the Vercel branch address from step 3, for example
     `https://awabus-git-mckay-<your-team>.vercel.app`
   - `SEED_SAMPLE_ON_START`: `true` (loads the sample data, see step 4)
   - `SEED_SAMPLE_PASSWORD`: a password you choose for all the sample accounts.
     It needs 8 or more characters with upper and lower case letters, a number
     and a symbol, for example `Preview#2026go`.
   - Leave every `ARKESEL_...` value empty, so no real texts or calls go out.
4. Deploy, then copy the service address, for example
   `https://awabus-preview.onrender.com`.

## 3. Vercel preview of the admin portal

1. In Vercel, open the AwaBus admin project, **Settings > Environment Variables**.
2. Add `VITE_API_URL` = `https://awabus-preview.onrender.com/api` (your address
   from step 2, with `/api` on the end). Tick **Preview** only, and choose the
   branch `mckay`. Do not tick Production.
3. Open **Deployments**, find the latest `mckay` deployment and choose
   **Redeploy**, so it picks up the new variable.
4. The branch address stays the same for every new push to `mckay`, for example
   `https://awabus-git-mckay-<your-team>.vercel.app`. Put that exact address in
   `CLIENT_URL` on Render if you have not already.

## 4. Sample data (loads by itself)

With `SEED_SAMPLE_ON_START=true`, the preview API fills the test database with
sample data the first time it starts. You do not run anything.

To check it worked, open the Render service, go to **Logs**, and look for
`[sample] Sample data loaded (7 accounts).` If you see `[sample] Skipped:`, the
line after it says why (for example, the database name has no `preview` in it).

It is safe to leave the setting on. The sample only goes into an empty
database whose name contains test, sample, preview, dev or local, so it never
adds anything twice and can never write into the live database.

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

Phase 1 does not change the driver app. When a later phase does, build a
preview APK from the `mckay` branch on Expo (project `awabus-driver`) and point
it at the preview API, so test drivers never reach the live server.

## Running the upgrade on the live database (later, when you decide)

Only after you approve merging into `main`. In the `server` folder, with the
live `MONGO_URI` set on your own machine:

```
node src/migrations/phase1Foundations.js          # dry run, writes nothing, prints a report
node src/migrations/phase1Foundations.js --apply  # writes the new records
```

It only adds records (organizations, people, accounts). It never changes or
deletes a school, admin or driver, and it is safe to run again.
