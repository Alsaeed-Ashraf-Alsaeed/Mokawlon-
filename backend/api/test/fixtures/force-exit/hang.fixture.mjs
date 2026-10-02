// A test file whose teardown fails while a socket is still open — the shape of a db test whose
// `clean()` throws before `pool.end()`. Run only by test-scripts.test.ts, never by a suite glob.
import { test, after } from 'node:test';
import net from 'node:net';

const server = net.createServer().listen(0);
const socket = net.connect(server.address().port);
test('the work passes', () => {});
after(async () => {
  throw new Error('the cleanup failed');
  // never reached, as `pool.end()` was not:
  socket.end(); server.close();
});
