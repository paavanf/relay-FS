// reap-expired.js
// Ends every proposed swap whose time has run out, in every organisation,
// and lets go of the shifts it held. The nightly workflow runs it
// (.github/workflows/nightly.yml); scripts/reap/runReap.js does the work.
//
//   npm run reap:expired
//
// It does what POST /api/v1/internal/reap-expired does, but straight on the
// database. The deployed API sleeps when idle, and Render's free plan can
// turn a request from GitHub's shared addresses away (429) instead of waking
// it, however often it is asked - so a nightly job cannot count on the API.
//
// Needs MONGODB_URI, and the server's own SUPABASE_URL and
// SUPABASE_PUBLISHABLE_KEY, which its settings check for: from the shell
// (GitHub Actions' secrets), or else from backend/.env. Safe to run any
// number of times.

try {
  process.loadEnvFile(new URL('../.env', import.meta.url));
} catch {
  // No .env at all; what is missing is said below.
}

const { runReap } = await import('./reap/runReap.js');
process.exitCode = await runReap(process.env);
