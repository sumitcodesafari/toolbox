import http from 'http';
import os from 'os';
import { DEFAULT_BRIDGE_PORT, VaultManager } from './vault';

function setCorsHeaders(res: http.ServerResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-DiskLens-Token');
}

function readJsonBody(req: http.IncomingMessage, maxBytes = 64 * 1024): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        resolve(raw ? (JSON.parse(raw) as Record<string, unknown>) : {});
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

export function startVaultBridgeServer(
  vaultManager: VaultManager,
  port = DEFAULT_BRIDGE_PORT
): http.Server {
  const server = http.createServer(async (req, res) => {
    setCorsHeaders(res);

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const reqUrl = req.url || '/';

    if (req.method === 'GET' && reqUrl === '/health') {
      const tokenHeader = String(req.headers['x-disklens-token'] || '');
      const expected = await vaultManager.getBridgeToken();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          app: 'DiskLens Vault',
          authenticated: tokenHeader === expected,
          machineName: os.hostname(),
        })
      );
      return;
    }

    if (req.method === 'POST' && reqUrl === '/vault/decision') {
      try {
        const expected = await vaultManager.getBridgeToken();
        const tokenHeader = String(req.headers['x-disklens-token'] || '');
        if (!tokenHeader || tokenHeader !== expected) {
          res.writeHead(401, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'Invalid or missing DiskLens pairing token' }));
          return;
        }

        const body = await readJsonBody(req);
        const decision = body.decision === 'yes' ? 'yes' : body.decision === 'no' ? 'no' : null;
        if (!decision) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'decision must be yes or no' }));
          return;
        }

        const result = await vaultManager.recordExtensionDecision({
          domain: typeof body.domain === 'string' ? body.domain : '',
          url: typeof body.url === 'string' ? body.url : undefined,
          username: typeof body.username === 'string' ? body.username : undefined,
          newPassword: typeof body.newPassword === 'string' ? body.newPassword : undefined,
          decision,
          machineName: typeof body.machineName === 'string' ? body.machineName : undefined,
        });

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(result));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: false,
            error: err instanceof Error ? err.message : 'Bad request',
          })
        );
      }
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'Not found' }));
  });

  server.on('error', () => {
    // Port may already be in use by another instance; fail silently so app still launches
  });

  server.listen(port, '127.0.0.1');
  return server;
}
