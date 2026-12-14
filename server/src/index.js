import 'dotenv/config';
import http from 'http';
import app from './app.js';
import connectDB from './config/db.js';
import initSocket from './sockets/index.js';
import { startStaleTripSweeper } from './services/staleTrips.js';
import { assignGuardianSchools } from './migrations/guardianSchools.js';
import { fixAlertLabels } from './migrations/honestAlertStatus.js';
import { giveStopsIds } from './migrations/stopIds.js';
import { seedSampleData } from './scripts/sampleData.js';

const PORT = process.env.PORT || 5000;

const start = async () => {
  await connectDB();
  await assignGuardianSchools();
  await fixAlertLabels();
  await giveStopsIds();

  // Preview servers only: load the made-up sample data into an empty test
  // database. Off unless SEED_SAMPLE_ON_START=true; never touches a database
  // that has data or whose name does not mark it as a test one.
  if (process.env.SEED_SAMPLE_ON_START === 'true') {
    try {
      const r = await seedSampleData({ password: (process.env.SEED_SAMPLE_PASSWORD || '').trim() });
      console.log(r.seeded ? `[sample] Sample data loaded (${r.accounts} accounts).` : `[sample] Skipped: ${r.reason}.`);
    } catch (err) {
      console.error(`[sample] Could not load sample data: ${err.message}`);
    }
  }

  const server = http.createServer(app);
  const io = initSocket(server, process.env.CLIENT_URL || '*');
  app.set('io', io);
  startStaleTripSweeper();

  server.listen(PORT, () => {
    console.log(`[server] AwaBus API listening on port ${PORT} (${process.env.NODE_ENV || 'development'})`);
  });
};

start();
