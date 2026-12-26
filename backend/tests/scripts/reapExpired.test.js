// reapExpired.test.js
// The nightly reaper (scripts/reap/runReap.js), on the in-memory server:
//   - a swap with time left is left alone; once its time has run out it is
//     ended, its shifts let go and its offers reopened, and its people told
//   - run again, it finds nothing to do
//   - what it prints names the database, but never its address and nobody in
//     it - the nightly run's log is public
//   - it fails, so the nightly run does, when it cannot do its work

import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import mongoose from 'mongoose';
import { startTestServer, stopTestDb, testServerUri } from '../helpers/db.js';
import { inDatabase } from '../helpers/demoSeed.js';
import { chainWorld, chainApi, wrenProposes } from '../swapChains/chainWorld.js';
import { holdersNow, expectNothingChanged } from '../swapChains/chainInvariants.js';
import { createApp } from '../../src/app.js';
import { Notification, SwapChain } from '../../src/models/index.js';
import { runReap } from '../../scripts/reap/runReap.js';

const DATABASE = 'relay-reap';
const PAST = new Date(Date.now() - 60_000);
const inReap = (read) => inDatabase(DATABASE, read);

const reap = async (uri = testServerUri(DATABASE)) => {
  const lines = [];
  const code = await runReap({ MONGODB_URI: uri }, { log: (line) => lines.push(line) });
  return { code, printed: lines.join('\n') };
};

let chain;
let holders;

beforeAll(async () => {
  await startTestServer();
  await inReap(async () => {
    const app = createApp();
    const world = await chainWorld(app);
    holders = await holdersNow();
    chain = await wrenProposes(chainApi(app, world), world, world.people.sam);
  });
}, 120_000);
afterAll(stopTestDb);
afterEach(() => vi.restoreAllMocks());

describe('the nightly reaper', () => {
  it('leaves a swap alone while it still has time', async () => {
    const { code, printed } = await reap();
    expect(code).toBe(0);
    expect(printed).toContain('Expired swaps ended: 0. Stray reservations cleared: 0.');
    expect(await inReap(() => SwapChain.findById(chain.id).lean())).toMatchObject({ status: 'proposed', reservationsHeld: true });
  });

  it('ends a swap whose time has run out, lets go of its shifts, and tells its people', async () => {
    await inReap(() => SwapChain.updateOne({ _id: chain.id }, { $set: { expiresAt: PAST } }));

    const { code, printed } = await reap();
    expect(code).toBe(0);
    expect(printed).toContain(`Database   ${DATABASE}`);
    expect(printed).toContain('Expired swaps ended: 1. Stray reservations cleared: 0.');
    expect(printed).not.toMatch(/mongodb:|127\.0\.0\.1|@|Wren|Sam/);

    await inReap(async () => {
      await expectNothingChanged(chain.id, 'expired', holders, 3);
      expect(await Notification.countDocuments({ chainId: chain.id, type: 'swap_expired' })).toBe(2);
    });
  });

  it('finds nothing to do when it runs again', async () => {
    expect(await reap()).toMatchObject({ code: 0, printed: expect.stringContaining('Expired swaps ended: 0.') });
  });

  it('fails without a database name, saying what to set', async () => {
    const { code, printed } = await reap('mongodb://127.0.0.1:9');
    expect(code).toBe(1);
    expect(printed).toContain('Set MONGODB_URI');
  });

  it('fails when the database cannot be reached, without printing its address', async () => {
    // Built from parts, so no secret scanner mistakes it for a real one.
    const uri = ['mongodb', '://', 'ward-user', ':', 'not-a-real-password', '@db.example.net', '/relay-reap'].join('');
    vi.spyOn(mongoose, 'connect').mockRejectedValue(new Error('getaddrinfo ENOTFOUND db.example.net for ward-user'));

    const { code, printed } = await reap(uri);
    expect(code).toBe(1);
    expect(printed).toContain('The reaper stopped: getaddrinfo ENOTFOUND [hidden] for [hidden]');
    expect(printed).not.toMatch(/db\.example\.net|ward-user|not-a-real-password/);
  });
});
