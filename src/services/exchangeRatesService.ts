import type {
  CurrencyCode,
  ExchangeRatesConfig,
  ExchangeRateSource,
} from '../types/nomad';
import { DEFAULT_DEMO_EXCHANGE_RATES } from '../utils/budgetEngine';

export const EXCHANGE_RATES_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
export const EXCHANGE_RATES_TIMEOUT_MS = 6000; // 6 seconds

export const SUPPORTED_EXCHANGE_CURRENCIES: CurrencyCode[] = [
  'GBP',
  'USD',
  'EUR',
  'THB',
  'VND',
  'MYR',
  'IDR',
  'JPY',
  'KRW',
  'TWD',
  'LKR',
  'NPR',
  'COP',
  'PEN',
  'ARS',
  'BRL',
  'CLP',
  'UYU',
  'SGD',
  'PHP',
  'KHR',
  'LAK',
];

export const CORE_EXCHANGE_CURRENCIES: CurrencyCode[] = [
  'USD',
  'EUR',
  'THB',
  'VND',
  'JPY',
  'IDR',
  'COP',
  'ARS',
];

const HIGH_DENOMINATION_CURRENCIES = new Set<CurrencyCode>([
  'VND',
  'IDR',
  'COP',
  'ARS',
  'KRW',
  'CLP',
  'KHR',
  'LAK',
]);

export interface FetchLiveExchangeRatesOptions {
  base?: CurrencyCode;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  fallbackRates?: Record<CurrencyCode, number>;
}

export interface FetchLiveExchangeRatesResult {
  ok: boolean;
  base: CurrencyCode;
  rates: Record<CurrencyCode, number>;
  fetchedAt: string;
  apiDate?: string;
  endpointUsed?: 'primary' | 'fallback';
  error?: string;
}

export function buildExchangeRatesUrls(base: CurrencyCode = 'GBP'): {
  primary: string;
  fallback: string;
} {
  const code = base.toLowerCase();
  return {
    primary: `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/${code}.json`,
    fallback: `https://latest.currency-api.pages.dev/v1/currencies/${code}.json`,
  };
}

/**
 * Rounds currency rates sensibly:
 * - High-denomination currencies (VND, IDR, COP, ARS, KRW, CLP, KHR, LAK) or rates >= 1000: whole numbers
 * - Mid-denomination rates (>= 100, e.g. JPY, LKR, NPR): 1 decimal place
 * - Standard rates (>= 1, e.g. USD, EUR, THB): 2 decimal places
 * - Small rates (< 1, e.g. when base is a weaker currency converting to GBP/USD): 4 significant digits
 */
export function roundExchangeRate(code: CurrencyCode, rawRate: number): number {
  if (!Number.isFinite(rawRate) || rawRate <= 0) return rawRate;
  if (HIGH_DENOMINATION_CURRENCIES.has(code) || rawRate >= 1000) {
    return Math.round(rawRate);
  }
  if (rawRate >= 100) {
    return Math.round(rawRate * 10) / 10;
  }
  if (rawRate >= 1) {
    return Math.round(rawRate * 100) / 100;
  }
  return Number(rawRate.toPrecision(4));
}

function parseRatesPayload(
  payload: unknown,
  base: CurrencyCode,
  fallbackRates: Record<CurrencyCode, number>
): { rates: Record<CurrencyCode, number>; apiDate?: string } | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return null;
  }
  const obj = payload as Record<string, unknown>;
  const baseKey = base.toLowerCase();
  const rawMap = obj[baseKey];
  if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) {
    return null;
  }

  const rateRecord = rawMap as Record<string, unknown>;
  const extracted: Record<CurrencyCode, number> = { ...fallbackRates };
  let validExtractedCount = 0;

  for (const code of SUPPORTED_EXCHANGE_CURRENCIES) {
    if (code === base) {
      extracted[code] = 1;
      continue;
    }
    const rawVal = rateRecord[code.toLowerCase()];
    if (typeof rawVal === 'number' && Number.isFinite(rawVal) && rawVal > 0) {
      extracted[code] = roundExchangeRate(code, rawVal);
      validExtractedCount += 1;
    }
  }

  // Ensure payload actually supplied meaningful currency data rather than an empty object
  const requiredSample: CurrencyCode[] = base === 'USD' ? ['GBP', 'EUR', 'THB'] : ['USD', 'EUR', 'THB'];
  const hasCoreSample = requiredSample.every((c) => {
    const rawVal = rateRecord[c.toLowerCase()];
    return typeof rawVal === 'number' && Number.isFinite(rawVal) && rawVal > 0;
  });

  if (validExtractedCount === 0 || !hasCoreSample) {
    return null;
  }

  const apiDate = typeof obj.date === 'string' && obj.date.length <= 40 ? obj.date : undefined;
  return { rates: extracted, apiDate };
}

async function fetchJsonWithTimeout(
  url: string,
  fetchImpl: typeof fetch,
  timeoutMs: number
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetches live daily exchange rates from the keyless Fawaz Ahmed Currency API
 * (jsDelivr primary CDN with Cloudflare Pages fallback), with a 6-second timeout
 * per endpoint and graceful offline error handling.
 */
export async function fetchLiveExchangeRates(
  options: FetchLiveExchangeRatesOptions = {}
): Promise<FetchLiveExchangeRatesResult> {
  const base: CurrencyCode = options.base || 'GBP';
  const timeoutMs = options.timeoutMs ?? EXCHANGE_RATES_TIMEOUT_MS;
  const fetchImpl = options.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch : undefined);
  const fallbackRates = options.fallbackRates ?? DEFAULT_DEMO_EXCHANGE_RATES.ratesFromGBP;
  const fetchedAt = new Date().toISOString();

  if (!fetchImpl) {
    return {
      ok: false,
      base,
      rates: { ...fallbackRates },
      fetchedAt,
      error: 'Live exchange rate fetching is unavailable in this environment.',
    };
  }

  const urls = buildExchangeRatesUrls(base);
  const endpoints: Array<{ kind: 'primary' | 'fallback'; url: string }> = [
    { kind: 'primary', url: urls.primary },
    { kind: 'fallback', url: urls.fallback },
  ];

  let lastReason = 'Network unavailable';

  for (const endpoint of endpoints) {
    try {
      const payload = await fetchJsonWithTimeout(endpoint.url, fetchImpl, timeoutMs);
      const parsed = parseRatesPayload(payload, base, fallbackRates);
      if (parsed) {
        return {
          ok: true,
          base,
          rates: parsed.rates,
          fetchedAt,
          apiDate: parsed.apiDate,
          endpointUsed: endpoint.kind,
        };
      }
      lastReason = 'Unexpected exchange-rate response format';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        lastReason = 'Request timed out';
      } else if (err instanceof Error && err.message) {
        lastReason = err.message;
      } else {
        lastReason = 'Network request failed';
      }
    }
  }

  return {
    ok: false,
    base,
    rates: { ...fallbackRates },
    fetchedAt,
    error: `Could not reach live exchange rate servers (${lastReason}). Retaining saved rates.`,
  };
}

/**
 * Resolves the canonical exchange rate source ('demo' | 'live' | 'manual')
 * with full backwards compatibility for legacy ExchangeRatesConfig objects.
 */
export function getExchangeRateSource(config: ExchangeRatesConfig | undefined): ExchangeRateSource {
  if (!config) return 'demo';
  if (
    config.exchangeRateSource === 'demo' ||
    config.exchangeRateSource === 'live' ||
    config.exchangeRateSource === 'manual'
  ) {
    return config.exchangeRateSource;
  }
  if (config.mode === 'manual') return 'manual';
  if (config.mode === 'live') return 'live';
  return 'demo';
}

/**
 * Determines whether the 24-hour background auto-refresh should run on app startup.
 * Never auto-refreshes when the user has manually edited rates.
 */
export function shouldAutoRefreshExchangeRates(
  config: ExchangeRatesConfig | undefined,
  nowMs: number = Date.now()
): boolean {
  const source = getExchangeRateSource(config);
  if (source === 'manual') return false;

  const updatedAt = config?.exchangeRatesUpdatedAt ?? null;
  if (!updatedAt) return true;

  const parsedMs = Date.parse(updatedAt);
  if (Number.isNaN(parsedMs)) return true;

  return nowMs - parsedMs >= EXCHANGE_RATES_CACHE_TTL_MS;
}

/**
 * Applies a fetched live-rates result to the current ExchangeRatesConfig:
 * - Retains existing rates on fetch failure (offline fallback).
 * - Protects manual user edits from background refreshes unless `force: true`
 *   (explicit user-triggered refresh).
 */
export function applyLiveRatesToConfig(
  current: ExchangeRatesConfig,
  result: FetchLiveExchangeRatesResult,
  options: { force?: boolean } = {}
): ExchangeRatesConfig {
  if (!result.ok) {
    return current;
  }
  const currentSource = getExchangeRateSource(current);
  if (!options.force && currentSource === 'manual') {
    return current;
  }

  return {
    mode: 'live',
    exchangeRateSource: 'live',
    exchangeRatesUpdatedAt: result.fetchedAt,
    lastUpdated: result.apiDate || result.fetchedAt.slice(0, 10),
    ratesFromGBP: {
      ...current.ratesFromGBP,
      ...result.rates,
      GBP: 1,
    },
  };
}

/**
 * Formats a concise human-readable relative timestamp for the Exchange Rates card.
 */
export function formatExchangeRatesUpdatedCaption(
  config: ExchangeRatesConfig,
  isOnline: boolean,
  nowMs: number = Date.now()
): string {
  const source = getExchangeRateSource(config);
  const updatedAt = config.exchangeRatesUpdatedAt ?? null;

  if (source === 'demo') {
    return isOnline
      ? `Using bundled demonstration rates (${config.lastUpdated})`
      : 'Offline · Using bundled demonstration rates';
  }

  const relative = formatRelativeAge(updatedAt, nowMs);

  if (source === 'manual') {
    return relative ? `Manual overrides saved ${relative}` : 'Using your custom manual rates';
  }

  if (!isOnline) {
    return relative
      ? `Using cached offline rates · updated ${relative}`
      : 'Using cached offline rates';
  }

  return relative ? `Last updated ${relative}` : `Live rates updated (${config.lastUpdated})`;
}

function formatRelativeAge(isoTimestamp: string | null, nowMs: number): string | null {
  if (!isoTimestamp) return null;
  const parsed = Date.parse(isoTimestamp);
  if (Number.isNaN(parsed)) return null;

  const diffMs = Math.max(0, nowMs - parsed);
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'} ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;

  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? 'day' : 'days'} ago`;
}
