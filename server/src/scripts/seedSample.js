// Fills an EMPTY test database with made-up sample data (see sampleData.js).
//
//   MONGO_URI=<test database> SEED_SAMPLE_PASSWORD='<a password>' node src/scripts/seedSample.js
//
// The preview API can also do this by itself on start: set
// SEED_SAMPLE_ON_START=true and SEED_SAMPLE_PASSWORD on it (docs/preview-setup.md).
import 'dotenv/config';
import mongoose from 'mongoose';
import { seedSampleData, SAMPLE_SIGN_INS } from './sampleData.js';

const uri = (process.env.MONGO_URI || '').trim();
const password = (process.env.SEED_SAMPLE_PASSWORD || '').trim();
if (!uri || !password) {
  console.error('Set MONGO_URI (a test database) and SEED_SAMPLE_PASSWORD. See the top of this script.');
  process.exit(1);
}

try {
  await mongoose.connect(uri);
  const result = await seedSampleData({ password });
  if (!result.seeded) {
    console.error(`No sample data added: ${result.reason}.`);
    process.exitCode = 1;
  } else {
    console.log(JSON.stringify(result, null, 2));
    console.log('\nSign in with SEED_SAMPLE_PASSWORD as:');
    for (const s of SAMPLE_SIGN_INS) console.log(`  ${s.signIn.padEnd(32)} ${s.who}`);
  }
} catch (err) {
  console.error('Sample seed failed:', err.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
