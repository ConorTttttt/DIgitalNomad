import React, { useState } from 'react';
import { ArrowLeftRight, RefreshCw } from 'lucide-react';
import { useNomad } from '../../context/NomadContext';
import {
  formatExchangeRatesUpdatedCaption,
  getExchangeRateSource,
} from '../../services/exchangeRatesService';
import {
  averageRainProbability,
  describeWeatherCode,
  formatTemperature,
  formatUpdatedAgo,
  getUpcomingDays,
  hasWeatherCoordinates,
  isStaleReading,
  type DestinationWeather,
  type TemperatureUnit,
} from '../../services/weatherService';
import type { CurrencyCode, Destination } from '../../types/nomad';
import { CURRENCY_SYMBOLS, formatExchangeAmount, getExchangeRate } from '../../utils/budgetEngine';
import { countryCurrencies, type CountryRecord } from '../../utils/countries';
import { SemanticLabel } from '../shared/StatusText';
import { AqiPill, WeatherIcon } from '../shared/WeatherDisplay';

const MUTED = 'text-[#57534E] dark:text-[#A8A29E]';
const PRIMARY = 'text-[#1C1917] dark:text-[#F5F2EB]';
const HEADING = `font-display text-sm font-bold ${PRIMARY}`;

/** One city's current weather, for a city card. */
export const CityWeather: React.FC<{
  city: Destination;
  entry: DestinationWeather | undefined;
  unit: TemperatureUnit;
  now: number;
  loading: boolean;
}> = ({ city, entry, unit, now, loading }) => {
  const { weather = null, air = null } = entry ?? {};
  if (!weather) {
    return (
      <p className={`text-xs ${MUTED}`}>
        {!hasWeatherCoordinates(city)
          ? 'Weather unavailable: no map location'
          : loading
            ? 'Loading weather…'
            : 'Weather unavailable'}
      </p>
    );
  }
  const today = getUpcomingDays(weather, now)[0];
  const rain = averageRainProbability(weather, now);
  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
      <span className={`inline-flex items-center gap-1.5 ${PRIMARY}`}>
        <WeatherIcon code={weather.weatherCode} className="h-5 w-5" />
        <span className="font-mono text-base font-semibold tabular-nums">
          {formatTemperature(weather.temperatureC, unit, true)}
        </span>
      </span>
      {(air || !loading) && <AqiPill air={air} now={now} />}
      <span className={`text-[11px] ${MUTED}`}>
        {describeWeatherCode(weather.weatherCode).label}
        {today && (
          <span className="font-mono tabular-nums">
            {' '}
            {formatTemperature(today.lowC, unit)}–{formatTemperature(today.highC, unit)}
          </span>
        )}
        {rain !== null && (
          <>
            {' · '}
            <span className="font-mono tabular-nums">{rain}%</span> avg rain chance
          </>
        )}
        {isStaleReading(weather, now) && !loading && ` · ${formatUpdatedAgo(weather.fetchedAt, now)}`}
      </span>
    </div>
  );
};

export const CountryMoney: React.FC<{ country: CountryRecord }> = ({ country }) => {
  const { state, cloudSync, refreshExchangeRates, exchangeRatesLoading, exchangeRatesError } = useNomad();
  const home = state.preferences.preferredCurrency;
  const { currencies, unsupported } = countryCurrencies(country);
  const foreign = currencies.filter((c) => c !== home);
  const source = getExchangeRateSource(state.exchangeRates);

  return (
    <div className="we-card space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className={HEADING}>Exchange rate</h3>
          {foreign.length > 0 && source === 'demo' && <SemanticLabel tone="amber">Demo rates</SemanticLabel>}
          {foreign.length > 0 && source === 'manual' && <SemanticLabel tone="grey">Your rates</SemanticLabel>}
        </div>
        {/* Refreshing replaces manual rates, so that stays a deliberate choice in Profile */}
        {foreign.length > 0 && source !== 'manual' && (
          <button
            type="button"
            onClick={() => void refreshExchangeRates()}
            disabled={exchangeRatesLoading}
            className="we-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${exchangeRatesLoading ? 'animate-spin' : ''}`} strokeWidth={1.5} />
            Refresh rates
          </button>
        )}
      </div>

      {unsupported && (
        <p className="text-xs text-[#B45309] dark:text-[#F59E0B]">
          {country.name}’s own currency is the {unsupported}, which NomadHQ has no rate for yet.
        </p>
      )}
      {currencies.length === 0 ? (
        <p className={`text-xs ${MUTED}`}>Add a city and its currency to see the exchange rate.</p>
      ) : foreign.length === 0 ? (
        <p className={`text-xs ${MUTED}`}>Costs here are in {home}, the same as your planner currency.</p>
      ) : (
        foreign.map((currency) => <CurrencyConverter key={currency} home={home} local={currency} />)
      )}

      {foreign.length > 0 && (
        <p role="status" className={`text-[11px] ${MUTED}`}>
          {formatExchangeRatesUpdatedCaption(state.exchangeRates, cloudSync.isOnline)}. Cards and cash machines may add
          fees.
          {exchangeRatesError && ` ${exchangeRatesError}`}
        </p>
      )}
    </div>
  );
};

const CurrencyConverter: React.FC<{ home: CurrencyCode; local: CurrencyCode }> = ({ home, local }) => {
  const { state } = useNomad();
  const [amount, setAmount] = useState('100');
  const [fromHome, setFromHome] = useState(true);
  const [from, to] = fromHome ? [home, local] : [local, home];
  const rate = getExchangeRate(from, to, state.exchangeRates);
  const homeRate = getExchangeRate(home, local, state.exchangeRates);
  const value = amount.trim() === '' ? NaN : Number(amount);

  if (rate === null || homeRate === null) {
    return <p className={`text-xs ${MUTED}`}>No rate available for {local}.</p>;
  }
  return (
    <div className="space-y-2.5">
      <p className={`font-mono text-xl font-semibold tabular-nums ${PRIMARY}`}>
        {CURRENCY_SYMBOLS[home]}1 = {formatExchangeAmount(homeRate, local)}
        <span className={`ml-2 text-xs font-normal ${MUTED}`}>{local}</span>
      </p>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-2">
          <span className={`font-mono text-xs ${MUTED}`}>{from}</span>
          <input
            type="number"
            min="0"
            step="any"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            aria-label={`Amount in ${from}`}
            className="we-input w-32 px-3 py-1.5 font-mono text-sm tabular-nums"
          />
        </label>
        <button
          type="button"
          onClick={() => setFromHome(!fromHome)}
          aria-label={`Convert from ${to} to ${from} instead`}
          className="we-btn-secondary p-2"
        >
          <ArrowLeftRight className="h-3.5 w-3.5" strokeWidth={1.5} />
        </button>
        <output className={`font-mono font-semibold tabular-nums ${PRIMARY}`}>
          {Number.isFinite(value) && value >= 0 ? `≈ ${formatExchangeAmount(value * rate, to)}` : '–'}
        </output>
      </div>
    </div>
  );
};
