// A free port for each run, so two test runs at once never talk to each other's server.
import net from 'node:net';
export const freePort = () => new Promise((resolve, reject) => { const s = net.createServer().once('error', reject).listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); }); });
