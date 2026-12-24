import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import { registerMcpRoutes } from './server/mcpRoutes.ts';
import { parseExternalLink } from './src/utils/linkParser.ts';
import {
  DailyRequestBudget,
  SlidingWindowRateLimiter,
  verifyProxyRequestAuth,
} from './src/utils/proxyGuard.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

function isPrivateOrBlockedHost(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    lower === 'localhost' ||
    lower === '::1' ||
    lower === '0:0:0:0:0:0:0:1' ||
    lower.startsWith('fe80:') ||
    lower.startsWith('fc') ||
    lower.startsWith('fd') ||
    lower.startsWith('::ffff:') ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  const ipv4Match = lower.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return true;
    }
  }
  return false;
}

function getGeminiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY;
  if (!key || key === 'MY_GEMINI_API_KEY' || key.trim().length < 10) {
    return null;
  }
  return new GoogleGenAI({
    apiKey: key,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const GMP_SOLUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';
const PLACE_ID_REGEX = /^[A-Za-z0-9_-]{10,200}$/;
const SESSION_TOKEN_REGEX = /^[A-Za-z0-9_-]{8,128}$/;

function getGoogleMapsApiKey(): string | null {
  const key = (
    process.env.GOOGLE_MAPS_API_KEY ||
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    ''
  ).trim();
  if (!key || key === 'MY_GOOGLE_MAPS_API_KEY' || key.length < 15) {
    return null;
  }
  return key;
}

function buildLocationBiasPayload(rawBias: unknown): Record<string, unknown> | undefined {
  if (!rawBias || typeof rawBias !== 'object') return undefined;
  const b = rawBias as { lat?: unknown; lng?: unknown; radiusMeters?: unknown };
  const lat = Number(b.lat);
  const lng = Number(b.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return undefined;
  }
  const rawRadius = Number(b.radiusMeters);
  const radius = Number.isFinite(rawRadius) ? Math.min(50000, Math.max(100, rawRadius)) : 15000;
  return {
    circle: {
      center: { latitude: lat, longitude: lng },
      radius,
    },
  };
}

async function handleGooglePlacesUpstreamError(
  upstream: Response,
  res: express.Response,
  contextLabel: string
) {
  const errBody = (await upstream.json().catch(() => ({}))) as {
    error?: { message?: string; status?: string };
  };
  const upstreamStatus = errBody?.error?.status || '';
  const isQuota = upstream.status === 429 || upstreamStatus === 'RESOURCE_EXHAUSTED';
  if (isQuota) {
    res.status(429).json({
      error: 'Google Maps Platform quota reached. Please try again later or check your project quota.',
      errorStatus: 'RESOURCE_EXHAUSTED',
      quotaExceeded: true,
    });
    return;
  }
  const statusCode = upstream.status === 400 || upstream.status === 403 ? upstream.status : 502;
  const safeMessage =
    statusCode === 400
      ? `Invalid ${contextLabel} request parameters.`
      : statusCode === 403
        ? `Google Maps API key does not have permission for ${contextLabel}. Check API restrictions in Google Cloud Console.`
        : `Unable to complete ${contextLabel} request right now.`;
  res.status(statusCode).json({
    error: safeMessage,
    errorStatus: upstreamStatus || undefined,
  });
}

const PLACES_DAILY_LIMIT = (() => {
  const raw = Number(process.env.GOOGLE_PLACES_DAILY_LIMIT);
  return Number.isFinite(raw) && raw > 0 ? Math.min(10000, Math.round(raw)) : 250;
})();

const autocompleteLimiter = new SlidingWindowRateLimiter(24, 60_000);
const searchDetailsLimiter = new SlidingWindowRateLimiter(12, 60_000);
const assistantLimiter = new SlidingWindowRateLimiter(12, 60_000);
const placesDailyBudget = new DailyRequestBudget(PLACES_DAILY_LIMIT);

function enforceProxyGuards(
  req: express.Request,
  res: express.Response,
  bucket: 'autocomplete' | 'search_details' | 'assistant'
): boolean {
  const authResult = verifyProxyRequestAuth({
    origin: req.get('origin'),
    host: req.get('host'),
    forwardedHost: req.get('x-forwarded-host'),
    clientHeader: req.get('x-nomadhq-client'),
    authorization: req.get('authorization'),
    requiredProxyToken: process.env.API_PROXY_TOKEN,
    appUrl: process.env.APP_URL,
  });
  if (!authResult.allowed) {
    res.status(authResult.status).json({ error: authResult.error });
    return false;
  }

  const clientIp = (req.ip || req.socket.remoteAddress || 'local').trim();
  const limiter =
    bucket === 'autocomplete'
      ? autocompleteLimiter
      : bucket === 'assistant'
        ? assistantLimiter
        : searchDetailsLimiter;
  const rate = limiter.check(`${bucket}:${clientIp}`);
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfterSeconds));
    res.status(429).json({
      error: `Too many requests — please wait ${rate.retryAfterSeconds}s before trying again.`,
      rateLimited: true,
    });
    return false;
  }

  if (bucket !== 'assistant') {
    const budget = placesDailyBudget.consume();
    if (!budget.allowed) {
      res.status(429).json({
        error: `Daily Google Places proxy limit (${budget.limit} requests/day) reached to protect API costs. Use manual paste-link or Takeout import, or adjust GOOGLE_PLACES_DAILY_LIMIT.`,
        rateLimited: true,
        dailyBudgetReached: true,
      });
      return false;
    }
  }

  return true;
}

async function startServer() {
  const app = express();
  registerMcpRoutes(app);
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    const geminiConfigured = Boolean(getGeminiClient());
    const googleMapsConfigured = Boolean(getGoogleMapsApiKey());
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      mode: 'local-first',
      geminiConfigured,
      firebaseConfigured: false,
      googleMapsConfigured,
      placesProxyProtected: true,
    });
  });

  // Google Places API (New) — Autocomplete proxy
  // Docs: https://developers.google.com/maps/documentation/places/web-service/place-autocomplete?utm_campaign=gmp_mcp_codeassist_v1_aistudio
  app.post('/api/places/autocomplete', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!enforceProxyGuards(req, res, 'autocomplete')) return;

    const apiKey = getGoogleMapsApiKey();
    if (!apiKey) {
      res.status(503).json({
        error:
          'Google Places API credentials are not configured on the server. Add GOOGLE_MAPS_API_KEY (or VITE_GOOGLE_MAPS_API_KEY) to enable live search and autocomplete.',
        configured: false,
      });
      return;
    }

    const input = typeof req.body?.input === 'string' ? req.body.input.trim() : '';
    if (input.length < 2 || input.length > 160) {
      res.status(400).json({ error: 'Search query must be between 2 and 160 characters.' });
      return;
    }

    const rawSessionToken = typeof req.body?.sessionToken === 'string' ? req.body.sessionToken.trim() : '';
    const sessionToken = SESSION_TOKEN_REGEX.test(rawSessionToken) ? rawSessionToken : undefined;
    const locationBias = buildLocationBiasPayload(req.body?.locationBias);

    const payload: Record<string, unknown> = {
      input,
      languageCode: 'en',
    };
    if (sessionToken) payload.sessionToken = sessionToken;
    if (locationBias) payload.locationBias = locationBias;

    try {
      const upstream = await fetch('https://places.googleapis.com/v1/places:autocomplete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-Maps-Solution-ID': GMP_SOLUTION_ID,
          'X-Goog-FieldMask':
            'suggestions.placePrediction.placeId,suggestions.placePrediction.text.text,suggestions.placePrediction.structuredFormat,suggestions.placePrediction.types',
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10000),
      });

      if (!upstream.ok) {
        await handleGooglePlacesUpstreamError(upstream, res, 'Places Autocomplete');
        return;
      }

      const data = (await upstream.json()) as { suggestions?: unknown[] };
      res.json({ suggestions: Array.isArray(data?.suggestions) ? data.suggestions : [] });
    } catch {
      res.status(502).json({ error: 'Unable to reach Google Places Autocomplete right now.' });
    }
  });

  // Google Places API (New) — Text Search proxy (Pro SKU fields only; omits coordinates so Places data is never plotted on OpenStreetMap)
  // Docs: https://developers.google.com/maps/documentation/places/web-service/text-search?utm_campaign=gmp_mcp_codeassist_v1_aistudio
  app.post('/api/places/search', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!enforceProxyGuards(req, res, 'search_details')) return;

    const apiKey = getGoogleMapsApiKey();
    if (!apiKey) {
      res.status(503).json({
        error:
          'Google Places API credentials are not configured on the server. Add GOOGLE_MAPS_API_KEY (or VITE_GOOGLE_MAPS_API_KEY) to enable live search.',
        configured: false,
      });
      return;
    }

    const textQuery = typeof req.body?.textQuery === 'string' ? req.body.textQuery.trim() : '';
    if (textQuery.length < 2 || textQuery.length > 160) {
      res.status(400).json({ error: 'Please enter a search query between 2 and 160 characters.' });
      return;
    }

    const rawPageSize = Number(req.body?.pageSize);
    const pageSize = Number.isFinite(rawPageSize) ? Math.min(8, Math.max(1, Math.round(rawPageSize))) : 6;
    const locationBias = buildLocationBiasPayload(req.body?.locationBias);

    const payload: Record<string, unknown> = {
      textQuery,
      languageCode: 'en',
      pageSize,
    };
    if (locationBias) payload.locationBias = locationBias;

    try {
      const upstream = await fetch('https://places.googleapis.com/v1/places:searchText', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-Maps-Solution-ID': GMP_SOLUTION_ID,
          'X-Goog-FieldMask':
            'places.id,places.displayName,places.formattedAddress,places.addressComponents,places.types,places.primaryType,places.googleMapsUri',
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10000),
      });

      if (!upstream.ok) {
        await handleGooglePlacesUpstreamError(upstream, res, 'Places Text Search');
        return;
      }

      const data = (await upstream.json()) as { places?: unknown[] };
      res.json({ places: Array.isArray(data?.places) ? data.places : [] });
    } catch {
      res.status(502).json({ error: 'Unable to reach Google Places Text Search right now.' });
    }
  });

  // Google Places API (New) — Place Details proxy (Pro SKU fields only, supports sessionToken; omits coordinates for non-Google-map compliance)
  // Docs: https://developers.google.com/maps/documentation/places/web-service/place-details?utm_campaign=gmp_mcp_codeassist_v1_aistudio
  app.get('/api/places/details/:placeId', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!enforceProxyGuards(req, res, 'search_details')) return;

    const apiKey = getGoogleMapsApiKey();
    if (!apiKey) {
      res.status(503).json({
        error: 'Google Places API credentials are not configured on the server.',
        configured: false,
      });
      return;
    }

    const placeId = String(req.params.placeId || '').trim();
    if (!PLACE_ID_REGEX.test(placeId)) {
      res.status(400).json({ error: 'Invalid Google Place ID format.' });
      return;
    }

    const rawSessionToken = typeof req.query.sessionToken === 'string' ? req.query.sessionToken.trim() : '';
    const sessionToken = SESSION_TOKEN_REGEX.test(rawSessionToken) ? rawSessionToken : undefined;

    const url = new URL(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`);
    url.searchParams.set('languageCode', 'en');
    if (sessionToken) {
      url.searchParams.set('sessionToken', sessionToken);
    }

    try {
      const upstream = await fetch(url.toString(), {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-Maps-Solution-ID': GMP_SOLUTION_ID,
          'X-Goog-FieldMask':
            'id,displayName,formattedAddress,addressComponents,types,primaryType,googleMapsUri',
        },
        signal: AbortSignal.timeout(10000),
      });

      if (!upstream.ok) {
        await handleGooglePlacesUpstreamError(upstream, res, 'Place Details');
        return;
      }

      const data = await upstream.json();
      res.json({ place: data });
    } catch {
      res.status(502).json({ error: 'Unable to retrieve Place Details right now.' });
    }
  });


  // Safe, SSRF-hardened Quick Save link parser endpoint
  app.post('/api/extract-link', (req, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    if (!rawUrl || rawUrl.length > 2048) {
      res.status(400).json({ error: 'Please provide a valid URL.' });
      return;
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      res.status(400).json({ error: 'Invalid URL format. Include https:// or http://.' });
      return;
    }

    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      res.status(400).json({ error: 'Only http:// and https:// links are supported.' });
      return;
    }

    if (isPrivateOrBlockedHost(parsedUrl.hostname)) {
      res.status(400).json({ error: 'Private or local network URLs cannot be processed.' });
      return;
    }

    const extracted = parseExternalLink(rawUrl);
    res.json({ extracted });
  });

  // Optional Gemini Planning Assistant endpoint
  app.post('/api/assistant', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!enforceProxyGuards(req, res, 'assistant')) return;

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to enable the optional AI planning assistant.',
      });
      return;
    }

    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    if (!prompt || prompt.length > 4000) {
      res.status(400).json({ error: 'Please enter a planning question (up to 4,000 characters).' });
      return;
    }

    const appContext = req.body?.context && typeof req.body.context === 'object' ? req.body.context : {};

    const systemInstruction = `You are the optional AI planning assistant inside NomadHQ, a local-first digital nomad travel and lifestyle planner.
Use British English (customise, socialise, kilometres, £ where preferred).
Base answers strictly on the structured NomadHQ user data provided (preferences, working hours, saved places, destinations, lifestyle plans, and trips).
CRITICAL RULES:
1. Never present AI-generated visa, immigration, legal, safety, or medical statements as verified facts. Always flag uncertainty and advise confirming with official government sources.
2. Never fabricate live accommodation prices, flight availability, or reviews. Clearly distinguish demonstration data from verified personal records.
3. If the user asks to categorise a place, extract booking details, or suggest a new saved place, include a structured proposedAction object so the user can preview and explicitly confirm before anything is saved. Never assume automatic writes.
4. Keep responses concise, structured, practical, and tailored to the user's employer time zone and budget.`;

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `User question: ${prompt}\n\nStructured NomadHQ context (JSON):\n${JSON.stringify(appContext).slice(0, 14000)}`,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              answer: {
                type: Type.STRING,
                description: 'Clear, helpful plain-text or markdown-lite answer grounded in the provided data.',
              },
              cautionNotice: {
                type: Type.STRING,
                description: 'Optional verification disclaimer for visa, legal, safety, or medical topics.',
              },
              proposedPlace: {
                type: Type.OBJECT,
                description: 'Optional suggested place to preview and confirm before saving.',
                properties: {
                  name: { type: Type.STRING },
                  category: { type: Type.STRING },
                  city: { type: Type.STRING },
                  country: { type: Type.STRING },
                  price: { type: Type.NUMBER },
                  currency: { type: Type.STRING },
                  notes: { type: Type.STRING },
                },
              },
            },
            required: ['answer'],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      let parsed: {
        answer?: string;
        cautionNotice?: string;
        proposedPlace?: {
          name?: string;
          category?: string;
          city?: string;
          country?: string;
          price?: number;
          currency?: string;
          notes?: string;
        };
      };

      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = { answer: rawText };
      }

      res.json({
        answer: parsed.answer || 'No response returned.',
        cautionNotice: parsed.cautionNotice || undefined,
        proposedPlace: parsed.proposedPlace?.name ? parsed.proposedPlace : undefined,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown Gemini API error';
      res.status(502).json({
        error: `Unable to reach the Gemini planning assistant: ${message}`,
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });

    // HMR WebSockets are disabled in middleware mode; serve a clean style-injection
    // shim for /@vite/client so browsers never attempt a failing ws:// connection.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NomadHQ server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start NomadHQ server:', err);
  process.exit(1);
});
