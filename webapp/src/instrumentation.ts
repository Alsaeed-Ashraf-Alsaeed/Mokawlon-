// منصة مقاولون — runs once, before this server takes a request.
//
// Node only: the check opens a Postgres connection, which the Edge runtime cannot.
// Kept to this one import so the Edge bundle never reaches `pg`.
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('./instrumentation-node');
  }
}
