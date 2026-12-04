/**
 * Preload for every script a test spawns (`--import tsx --import <this file>`): any outgoing connection ends the
 * process with status 97 and `NETWORK BLOCKED` on stderr, so a script that slips past the wallet guard cannot reach a
 * node. tests/wallet-guard.test.ts checks that this preload really blocks.
 */
import net from 'node:net';
import tls from 'node:tls';

const block = (): never => {
  process.stderr.write('NETWORK BLOCKED: tests may not open connections\n');
  process.exit(97);
};

net.Socket.prototype.connect = block as unknown as typeof net.Socket.prototype.connect;
net.connect = block as unknown as typeof net.connect;
net.createConnection = block as unknown as typeof net.createConnection;
tls.connect = block as unknown as typeof tls.connect;
