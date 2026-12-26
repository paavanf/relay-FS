// runReap.js
// The nightly reaper from start to finish: connect, let go of every swap
// reservation whose time has run out (services/swapChain/
// reapExpiredChains.service.js), and say how many there were.
//
// Kept apart from reap-expired.js so the tests can call it against an
// in-memory database. Like the demo seed it prints the database's name and
// never its address, blanks credentials out of any error (demo/guards.js),
// and returns an exit code rather than exiting. It names nobody either: the
// nightly run's log is public.

import mongoose from 'mongoose';
import { databaseNameOf, scrub } from '../demo/guards.js';
import { reapExpiredChains } from '../../src/services/swapChain/index.js';

export async function runReap(env, { log = console.log } = {}) {
  const uri = env.MONGODB_URI?.trim();
  const database = databaseNameOf(uri);

  log('Relay: let go of expired swap reservations\n');
  log(`  Database   ${database ?? '(none named)'}`);
  if (!database) {
    log('\nSet MONGODB_URI to the database to tidy up, with its name before the "?".');
    return 1;
  }

  try {
    // Like the deployed API, it leaves the database's indexes alone.
    await mongoose.connect(uri, { dbName: database, serverSelectionTimeoutMS: 10_000, autoIndex: false, autoCreate: false });
    const { expired, released } = await reapExpiredChains();
    log(`\nExpired swaps ended: ${expired}. Stray reservations cleared: ${released}.`);
    return 0;
  } catch (err) {
    log(`\nThe reaper stopped: ${scrub(err?.message ?? err, uri)}`);
    return 1;
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
}
