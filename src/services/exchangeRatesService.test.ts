import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyLiveRatesToConfig,
  buildExchangeRatesUrls,
  EXCHANGE_RATES_CACHE_TTL_MS,
  fetchLiveExchangeRates,
  formatExchangeRatesUpdatedCaption,
  getExchangeRateSource,
  roundExchangeRate,
  shouldAutoRefreshExchangeRates,
} from './exchangeRatesService';
import { DEFAULT_DEMO_EXCHANGE_RATES } from '../utils/budgetEngine';
import { createInitialAppState } from '../data/seedData';
import {
  createEmptyCloudSnapshot,
  createEmptyTombstones,
  reconcileLiveRemoteUpdate,
  sanitizeSettingsForCloudSync,
} from '../utils/cloudSyncEngine';
import type { ExchangeRatesConfig } from '../types/nomad';

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

test('fetches live GBP rates from primary jsDelivr endpoint and rounds currencies sensibly', async () => {
  const requestedUrls: string[] = [];
  const mockFetch: typeof fetch = async (input) => {
    requestedUrls.push(String(input));
    return makeJsonResponse({
      date: '2026-12-24',
      gbp: {
        usd: 1.28456,
        eur: 1.19234,
        thb: 43.876,
        vnd: 32541.78,
        jpy: 196.44,
        idr: 20612.4,
        cop: 5389.6,
        ars: 1384.9,
      },
    });
  };

  const result = await fetchLiveExchangeRates({ base: 'GBP', fetchImpl: mockFetch });
  const urls = buildExchangeRatesUrls('GBP');

  assert.equal(result.ok, true);
  assert.equal(result.endpointUsed, 'primary');
  assert.deepEqual(requestedUrls, [urls.primary]);
  assert.equal(result.apiDate, '2026-12-24');
  assert.equal(result.rates.GBP, 1);
  assert.equal(result.rates.USD, 1.28);
  assert.equal(result.rates.EUR, 1.19);
  assert.equal(result.rates.THB, 43.88);
  assert.equal(result.rates.JPY, 196.4);
  assert.equal(result.rates.VND, 32542);
  assert.equal(result.rates.IDR, 20612);
  assert.equal(result.rates.COP, 5390);
  assert.equal(result.rates.ARS, 1385);
});

test('supports alternate base currencies and extracts GBP with sensible precision', async () => {
  const mockFetch: typeof fetch = async () =>
    makeJsonResponse({
      date: '2026-12-24',
      usd: {
        gbp: 0.781234,
        eur: 0.92678,
        thb: 34.129,
        vnd: 25412.2,
      },
    });

  const result = await fetchLiveExchangeRates({ base: 'USD', fetchImpl: mockFetch });

  assert.equal(result.ok, true);
  assert.equal(result.rates.USD, 1);
  assert.equal(result.rates.GBP, 0.7812);
  assert.equal(result.rates.EUR, 0.9268);
  assert.equal(result.rates.THB, 34.13);
  assert.equal(result.rates.VND, 25412);
  assert.equal(roundExchangeRate('GBP', 0.000031245), 0.00003125);
});

test('falls back to Cloudflare Pages endpoint when primary jsDelivr fails', async () => {
  const requestedUrls: string[] = [];
  const urls = buildExchangeRatesUrls('GBP');

  const mockFetch: typeof fetch = async (input) => {
    const url = String(input);
    requestedUrls.push(url);
    if (url === urls.primary) {
      return new Response('Service Unavailable', { status: 503 });
    }
    return makeJsonResponse({
      date: '2026-12-24',
      gbp: {
        usd: 1.31,
        eur: 1.21,
        thb: 45.1,
        vnd: 33000.4,
      },
    });
  };

  const result = await fetchLiveExchangeRates({ base: 'GBP', fetchImpl: mockFetch });

  assert.equal(result.ok, true);
  assert.equal(result.endpointUsed, 'fallback');
  assert.deepEqual(requestedUrls, [urls.primary, urls.fallback]);
  assert.equal(result.rates.USD, 1.31);
  assert.equal(result.rates.VND, 33000);
});

test('retains cached live rates gracefully when both endpoints fail offline or time out', async () => {
  const cachedLive: ExchangeRatesConfig = {
    mode: 'live',
    exchangeRateSource: 'live',
    exchangeRatesUpdatedAt: '2026-12-23T09:00:00.000Z',
    lastUpdated: '2026-12-23',
    ratesFromGBP: {
      ...DEFAULT_DEMO_EXCHANGE_RATES.ratesFromGBP,
      USD: 1.29,
      THB: 44.8,
    },
  };

  const offlineFetch: typeof fetch = async () => {
    throw new Error('Failed to fetch');
  };

  const result = await fetchLiveExchangeRates({
    base: 'GBP',
    fetchImpl: offlineFetch,
    fallbackRates: cachedLive.ratesFromGBP,
  });

  assert.equal(result.ok, false);
  assert.ok(result.error && result.error.includes('Failed to fetch'));

  const next = applyLiveRatesToConfig(cachedLive, result, { force: true });
  assert.strictEqual(next, cachedLive);
  assert.equal(next.ratesFromGBP.USD, 1.29);
  assert.equal(next.exchangeRateSource, 'live');
});

test('enforces 24-hour auto-cache window and protects manual overrides from background refreshes', () => {
  const now = Date.parse('2026-12-24T12:00:00.000Z');

  // Demo rates should auto-refresh
  assert.equal(shouldAutoRefreshExchangeRates(DEFAULT_DEMO_EXCHANGE_RATES, now), true);

  // Fresh live rates (< 24h) should NOT auto-refresh
  const freshLive: ExchangeRatesConfig = {
    ...DEFAULT_DEMO_EXCHANGE_RATES,
    mode: 'live',
    exchangeRateSource: 'live',
    exchangeRatesUpdatedAt: new Date(now - 2 * 60 * 60 * 1000).toISOString(),
  };
  assert.equal(shouldAutoRefreshExchangeRates(freshLive, now), false);

  // Stale live rates (>= 24h) SHOULD auto-refresh
  const staleLive: ExchangeRatesConfig = {
    ...freshLive,
    exchangeRatesUpdatedAt: new Date(now - EXCHANGE_RATES_CACHE_TTL_MS - 1000).toISOString(),
  };
  assert.equal(shouldAutoRefreshExchangeRates(staleLive, now), true);

  // Manual overrides must NEVER auto-refresh and must NOT be overwritten by background fetch
  const manualConfig: ExchangeRatesConfig = {
    ...DEFAULT_DEMO_EXCHANGE_RATES,
    mode: 'manual',
    exchangeRateSource: 'manual',
    exchangeRatesUpdatedAt: new Date(now - 72 * 60 * 60 * 1000).toISOString(),
    ratesFromGBP: {
      ...DEFAULT_DEMO_EXCHANGE_RATES.ratesFromGBP,
      USD: 1.5,
    },
  };
  assert.equal(shouldAutoRefreshExchangeRates(manualConfig, now), false);
  assert.equal(getExchangeRateSource(manualConfig), 'manual');

  const liveFetchResult = {
    ok: true,
    base: 'GBP' as const,
    rates: {
      ...DEFAULT_DEMO_EXCHANGE_RATES.ratesFromGBP,
      USD: 1.28,
    },
    fetchedAt: new Date(now).toISOString(),
    apiDate: '2026-12-24',
    endpointUsed: 'primary' as const,
  };

  // Background refresh (force: false) leaves manual rates untouched
  const afterBackground = applyLiveRatesToConfig(manualConfig, liveFetchResult, { force: false });
  assert.strictEqual(afterBackground, manualConfig);
  assert.equal(afterBackground.ratesFromGBP.USD, 1.5);
  assert.equal(afterBackground.exchangeRateSource, 'manual');

  // Explicit user refresh (force: true) replaces manual rates with live rates
  const afterExplicit = applyLiveRatesToConfig(manualConfig, liveFetchResult, { force: true });
  assert.equal(afterExplicit.exchangeRateSource, 'live');
  assert.equal(afterExplicit.mode, 'live');
  assert.equal(afterExplicit.ratesFromGBP.USD, 1.28);
  assert.equal(afterExplicit.exchangeRatesUpdatedAt, new Date(now).toISOString());
});

test('formats relative captions and keeps Firestore cloud sync settings schema-compliant', () => {
  const now = Date.parse('2026-12-24T12:00:00.000Z');
  const liveConfig: ExchangeRatesConfig = {
    ...DEFAULT_DEMO_EXCHANGE_RATES,
    mode: 'live',
    exchangeRateSource: 'live',
    exchangeRatesUpdatedAt: new Date(now - 2 * 60 * 60 * 1000).toISOString(),
    lastUpdated: '2026-12-24',
    ratesFromGBP: {
      ...DEFAULT_DEMO_EXCHANGE_RATES.ratesFromGBP,
      USD: 1.32,
    },
  };

  assert.equal(formatExchangeRatesUpdatedCaption(liveConfig, true, now), 'Last updated 2 hours ago');
  assert.equal(
    formatExchangeRatesUpdatedCaption(liveConfig, false, now),
    'Using cached offline rates · updated 2 hours ago'
  );

  // Cloud sync settings sanitiser must emit only Firestore-allowed keys & mode values
  const localState = {
    ...createInitialAppState(),
    exchangeRates: liveConfig,
  };
  const sanitized = sanitizeSettingsForCloudSync(localState);
  assert.deepEqual(Object.keys(sanitized.exchangeRates).sort(), ['lastUpdated', 'mode', 'ratesFromGBP']);
  assert.equal(sanitized.exchangeRates.mode, 'demonstration');

  // Reconciling remote non-manual settings must not wipe local live cached rates
  const remoteSnapshot = createEmptyCloudSnapshot();
  remoteSnapshot.settings = sanitized;
  const { nextState } = reconcileLiveRemoteUpdate(
    localState,
    remoteSnapshot,
    new Set(),
    createEmptyTombstones()
  );
  assert.equal(nextState.exchangeRates.exchangeRateSource, 'live');
  assert.equal(nextState.exchangeRates.ratesFromGBP.USD, 1.32);
});
