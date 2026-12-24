import React, { useState } from 'react';
import { ArrowLeftRight, CloudSun, RefreshCw } from 'lucide-react';
import { useNomad } from '../../context/NomadContext';
import { useTemperatureUnit, useWeather } from '../../hooks/useWeather';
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
} from '../../services/weatherService';
import type { CurrencyCode } from '../../types/nomad';
import { CURRENCY_SYMBOLS, formatExchangeAmount, getExchangeRate } from '../../utils/budgetEngine';
import { countryCurrencies, type CountryRecord } from '../../utils/countries';
import { SemanticLabel } from '../shared/StatusText';
import { WeatherComparePanel } from '../shared/WeatherComparePanel';
import { AqiPill, WeatherAttribution, WeatherIcon } from '../shared/WeatherDisplay';

const MUTED = 'text-[#57534E] dark:text-[#A8A29E]';
const PRIMARY = 'text-[#1C1917] dark:text-[#F5F2EB]';
const HEADING = `font-display text-sm font-bold ${PRIMARY}`;

/** Live weather and exchange rates for a country page. */
export const CountryPlanning: React.FC<{
  country: CountryRecord;
  onOpenDestination: (destinationId: string) => void;
}> = ({ country, onOpenDestination }) => (
  <section aria-label={`Weather and money in ${country.name}`} className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
    <CountryWeather country={country} onOpenDestination={onOpenDestination} />
    <CountryMoney country={country} />
  </section>
);

const CountryWeather: React.FC<{
  country: CountryRecord;
  onOpenDestination: (destinationId: string) => void;
}> = ({ country, onOpenDestination }) => {
  const unit = useTemperatureUnit();
  const [comparing, setComparing] = useState(false);
  const { data, loading, now } = useWeather(country.cities);
  const located = country.cities.filter(hasWeatherCoordinates);

  return (
    <div className="we-card space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className={HEADING}>Weather now</h3>
        {located.length > 0 && (
          <button
            type="button"
            onClick={() => setComparing(true)}
            className="we-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs"
          >
            <CloudSun className="h-3.5 w-3.5" strokeWidth={1.5} />
            7-day forecast
          </button>
        )}
      </div>

      {country.cities.length === 0 ? (
        <p className={`text-xs ${MUTED}`}>Weather is shown by city, and {country.name} has none in your planner yet.</p>
      ) : (
        <ul className="divide-y divide-[#E2DDD5] dark:divide-[#332F2A]">
          {country.cities.map((city) => {
            const { weather = null, air = null } = data[city.id] ?? {};
            const today = weather ? getUpcomingDays(weather, now)[0] : undefined;
            const rain = weather ? averageRainProbability(weather, now) : null;
            return (
              <li key={city.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 py-2.5 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => onOpenDestination(city.id)}
                    className={`text-left text-xs font-semibold hover:underline ${PRIMARY}`}
                  >
                    {city.city}
                  </button>
                  <p className={`text-[11px] ${MUTED}`}>
                    {weather ? (
                      <>
                        {describeWeatherCode(weather.weatherCode).label}
                        {today && (
                          <>
                            {' · '}
                            <span className="font-mono tabular-nums">
                              {formatTemperature(today.lowC, unit)}–{formatTemperature(today.highC, unit)}
                            </span>
                          </>
                        )}
                        {rain !== null && (
                          <>
                            {' · '}
                            <span className="font-mono tabular-nums">{rain}%</span> avg rain chance
                          </>
                        )}
                        {isStaleReading(weather, now) && !loading && ` · ${formatUpdatedAgo(weather.fetchedAt, now)}`}
                      </>
                    ) : !hasWeatherCoordinates(city) ? (
                      'Weather unavailable: no map coordinates'
                    ) : loading ? (
                      'Loading weather…'
                    ) : (
                      'Weather unavailable'
                    )}
                  </p>
                </div>
                <div className="flex items-center gap-2.5">
                  {weather && (
                    <span className={`inline-flex items-center gap-1.5 ${PRIMARY}`}>
                      <WeatherIcon code={weather.weatherCode} className="h-5 w-5" />
                      <span className="font-mono text-base font-semibold tabular-nums">
                        {formatTemperature(weather.temperatureC, unit, true)}
                      </span>
                    </span>
                  )}
                  {(air || (weather && !loading)) && <AqiPill air={air} now={now} />}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {located.length > 0 && <WeatherAttribution />}
      {comparing && (
        <WeatherComparePanel initialIds={located.map((d) => d.id)} onClose={() => setComparing(false)} />
      )}
    </div>
  );
};

const CountryMoney: React.FC<{ country: CountryRecord }> = ({ country }) => {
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
