// A test file whose cleanup fails while a socket is open — and whose teardown closes the socket
// in `finally`, as every db test's does. Run only by test-scripts.test.ts, never by a suite glob.
import { test, after } from 'node:test';
import net from 'node:net';

const server = net.createServer().listen(0);
const socket = net.connect(server.address().port);
test('the work passes', () => {});
after(async () => {
  try { throw new Error('the cleanup failed'); } finally { socket.end(); server.close(); }
});
