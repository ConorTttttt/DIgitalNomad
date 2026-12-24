import express, { type Express, type Request } from 'express';
import { clearCredentials, readCredentials, saveCredentials } from './mcpCredentials.ts';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}

/**
 * Only a browser on this computer may connect the MCP server. The Host check blocks
 * DNS rebinding; the forwarded checks block reverse proxies and hosted copies.
 */
function isLocalRequest(req: Request): boolean {
  const { origin, host, forwarded } = req.headers;
  return (
    LOOPBACK.has(req.socket.remoteAddress ?? '') &&
    LOCAL_HOSTS.has(hostnameOf(`http://${host}`)) &&
    (!origin || LOCAL_HOSTS.has(hostnameOf(origin))) &&
    !forwarded &&
    !req.headers['x-forwarded-for']
  );
}

export function registerMcpRoutes(app: Express): void {
  app.use('/api/mcp/connection', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (isLocalRequest(req)) next();
    else res.status(403).json({ error: 'Only available on the computer running NomadHQ.' });
  });

  app.get('/api/mcp/connection', (_req, res) => {
    res.json({ uid: readCredentials()?.uid ?? null });
  });

  app.put('/api/mcp/connection', express.json({ limit: '16kb' }), (req, res) => {
    const { uid, refreshToken } = req.body ?? {};
    if (typeof uid !== 'string' || !uid || typeof refreshToken !== 'string' || !refreshToken) {
      res.status(400).json({ error: 'Missing sign-in details.' });
      return;
    }
    if (readCredentials()?.uid !== uid) clearCredentials();
    saveCredentials({ uid, refreshToken });
    res.json({ uid });
  });

  app.delete('/api/mcp/connection', (_req, res) => {
    clearCredentials();
    res.json({ uid: null });
  });
}
