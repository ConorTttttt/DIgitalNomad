import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import { registerStateRoutes } from './server/stateRoutes.ts';
import { parseExternalLink } from './src/utils/linkParser.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

function isPrivateOrBlockedHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '::1' ||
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

async function startServer() {
  const app = express();
  registerStateRoutes(app);
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    const geminiConfigured = Boolean(getGeminiClient());
    res.json({
      ok: true,
      mode: 'local-first',
      geminiConfigured,
      firebaseConfigured: false,
      googleMapsConfigured: false,
    });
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
      server: { middlewareMode: true },
      appType: 'spa',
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
