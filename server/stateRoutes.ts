import express, { type Express, type Request } from 'express';
import { isAppState, readStored, saveIfCurrent } from './stateStore.ts';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

function hostnameOf(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

/**
 * There is no login, so planner data is only served to a browser on this computer.
 * The Host check blocks DNS rebinding; the forwarded check blocks reverse proxies.
 */
function isLocalRequest(req: Request): boolean {
  const origin = req.headers.origin;
  return (
    LOOPBACK.has(req.socket.remoteAddress ?? '') &&
    LOCAL_HOSTS.has(hostnameOf(`http://${req.headers.host}`) ?? '') &&
    !req.headers['x-forwarded-for'] &&
    !req.headers.forwarded &&
    (!origin || LOCAL_HOSTS.has(hostnameOf(origin) ?? ''))
  );
}

export function registerStateRoutes(app: Express): void {
  app.use('/api/state', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (isLocalRequest(req)) next();
    else res.status(403).json({ error: 'Sync is only available on the computer running NomadHQ.' });
  });

  app.get('/api/state', (req, res) => {
    const stored = readStored();
    if (stored && stored.revision === req.query.since) res.json({ unchanged: true });
    else res.json({ stored });
  });

  app.put('/api/state', express.json({ limit: '10mb' }), async (req, res) => {
    const { state, baseRevision } = req.body ?? {};
    if (!isAppState(state) || (baseRevision !== null && typeof baseRevision !== 'string')) {
      res.status(400).json({ error: 'Invalid NomadHQ data.' });
      return;
    }
    try {
      const saved = await saveIfCurrent(state, baseRevision);
      if (saved) res.json({ revision: saved.revision });
      else res.status(409).json({ error: 'The data changed since it was last read.' });
    } catch (err) {
      console.error('Failed to save NomadHQ data:', err);
      res.status(500).json({ error: 'Could not save NomadHQ data.' });
    }
  });
}
