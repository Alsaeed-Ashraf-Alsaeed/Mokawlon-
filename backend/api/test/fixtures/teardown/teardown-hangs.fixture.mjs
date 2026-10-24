// A test file whose cleanup fails while a socket is open, and whose teardown closes the socket
// only after the cleanup — the shape every db test's had before S-1. Run only by
// test-scripts.test.ts, never by a suite glob.
import { test, after } from 'node:test';
import { writeFileSync } from 'node:fs';
import net from 'node:net';

// Who this process is, for the test that has to see it gone; and a bound on how long it can
// outlive whoever started it, should the kill of its group ever miss it.
if (process.env.MK_FIXTURE_PIDFILE) writeFileSync(process.env.MK_FIXTURE_PIDFILE, String(process.pid));
setTimeout(() => process.exit(3), 15_000).unref();

const server = net.createServer().listen(0);
const socket = net.connect(server.address().port);
test('the work passes', () => {});
after(async () => {
  // Where the hang begins: the control's window opens here, so it holds the hang and nothing before it.
  if (process.env.MK_FIXTURE_HOOKFILE) writeFileSync(process.env.MK_FIXTURE_HOOKFILE, '1');
  throw new Error('the cleanup failed');
  // never reached, as `pool.end()` was not:
  socket.end(); server.close();
});
