import React from 'react';
import type { Destination } from '../../types/nomad';
import {
  describeEuropeanAqi,
  describeWeatherCode,
  formatTemperature,
  formatUpdatedAgo,
  getUpcomingDays,
  hasWeatherCoordinates,
  isStaleReading,
  type AirReading,
  type DestinationWeather,
  type TemperatureUnit,
  type WeatherReading,
} from '../../services/weatherService';
import { useTemperatureUnit, useWeather } from '../../hooks/useWeather';
import { TONE_CLASSES } from './StatusText';

const MUTED = 'text-[#57534E] dark:text-[#A8A29E]';
const PRIMARY = 'text-[#1C1917] dark:text-[#F5F2EB]';

export const WeatherIcon: React.FC<{ code: number | null; className?: string }> = ({
  code,
  className = 'h-4 w-4',
}) => {
  const { icon: Icon } = describeWeatherCode(code);
  return <Icon className={className} strokeWidth={1.5} aria-hidden="true" />;
};

/** Spoken equivalent of the card pill, for card buttons that set their own label. */
export function weatherAriaSuffix(
  entry: DestinationWeather | undefined,
  unit: TemperatureUnit,
  now: number
): string {
  if (!entry?.weather) return '';
  const { weather } = entry;
  const when = isStaleReading(weather, now) ? `Weather ${formatUpdatedAgo(weather.fetchedAt, now)}` : 'Now';
  return `. ${when}: ${formatTemperature(weather.temperatureC, unit, true)}, ${describeWeatherCode(weather.weatherCode).label}`;
}

/** Temperature pill for destination photos. */
export const WeatherPill: React.FC<{
  entry: DestinationWeather | undefined;
  unit: TemperatureUnit;
  now: number;
  failed: boolean;
}> = ({ entry, unit, now, failed }) => {
  const weather = entry?.weather;
  const base =
    'inline-flex items-center gap-1 rounded-full border border-white/25 bg-[#161513]/50 px-2.5 py-1 text-[11px] font-medium text-[#F5F2EB] backdrop-blur-md';
  if (!weather) {
    return failed ? <span className={`${base} opacity-80`}>Weather unavailable</span> : null;
  }
  const age = formatUpdatedAgo(weather.fetchedAt, now);
  return (
    <span
      className={base}
      title={`${describeWeatherCode(weather.weatherCode).label} · updated ${age} · Weather data by Open-Meteo`}
    >
      <WeatherIcon code={weather.weatherCode} className="h-3.5 w-3.5" />
      <span className="font-mono font-semibold tabular-nums">
        {formatTemperature(weather.temperatureC, unit, true)}
      </span>
      {isStaleReading(weather, now) && <span className="opacity-80">{age}</span>}
    </span>
  );
};

export const AqiPill: React.FC<{ air: AirReading | null; now: number }> = ({ air, now }) => {
  const base =
    'inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium';
  if (!air) return <span className={`${base} ${TONE_CLASSES.grey}`}>AQI unavailable</span>;
  const { label, tone } = describeEuropeanAqi(air.europeanAqi);
  return (
    <span
      className={`${base} gap-1 ${TONE_CLASSES[tone]}`}
      title={`European AQI${air.pm25 !== null ? ` · PM2.5 ${air.pm25} µg/m³` : ''} · updated ${formatUpdatedAgo(air.fetchedAt, now)}`}
    >
      <span className="font-mono font-semibold tabular-nums">AQI {Math.round(air.europeanAqi)}</span>
      {label}
    </span>
  );
};

export const ForecastStrip: React.FC<{
  weather: WeatherReading;
  unit: TemperatureUnit;
  now: number;
}> = ({ weather, unit, now }) => (
  <ol aria-label="7-day forecast" className="grid grid-cols-7 gap-0.5 rounded-[12px] bg-[#EFECE6]/60 px-1 py-2 dark:bg-[#2A2723]/60">
    {getUpcomingDays(weather, now).map((day) => {
      const { label } = describeWeatherCode(day.weatherCode);
      return (
        <li key={day.date} title={label} className={`flex min-w-0 flex-col items-center gap-1 text-[11px] ${MUTED}`}>
          <span className="font-medium">{day.dayLabel}</span>
          <WeatherIcon code={day.weatherCode} className={`h-4 w-4 ${PRIMARY}`} />
          <span className="sr-only">{label}, high</span>
          <span className={`font-mono font-semibold tabular-nums ${PRIMARY}`}>
            {formatTemperature(day.highC, unit)}
          </span>
          <span className="sr-only">low</span>
          <span className="font-mono tabular-nums">{formatTemperature(day.lowC, unit)}</span>
          <span className="sr-only">chance of rain</span>
          <span className="font-mono text-[10px] tabular-nums text-[#2F5D50] dark:text-[#52947E]">
            {day.rainProbabilityPct !== null ? `${Math.round(day.rainProbabilityPct)}%` : '–'}
          </span>
        </li>
      );
    })}
  </ol>
);

/** Current conditions and forecast, shared by the comparison panel and the destination profile. */
export const WeatherDetails: React.FC<{
  entry: DestinationWeather | undefined;
  unit: TemperatureUnit;
  now: number;
  loading: boolean;
}> = ({ entry, unit, now, loading }) => {
  const weather = entry?.weather ?? null;
  const air = entry?.air ?? null;
  const uv = weather ? getUpcomingDays(weather, now)[0]?.uvIndexMax ?? null : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {weather ? (
          <div className="flex items-center gap-2.5">
            <WeatherIcon code={weather.weatherCode} className={`h-7 w-7 ${PRIMARY}`} />
            <div>
              <p className={`font-mono text-2xl font-semibold leading-none tabular-nums ${PRIMARY}`}>
                {formatTemperature(weather.temperatureC, unit, true)}
              </p>
              <p className={`mt-1 text-xs ${MUTED}`}>
                {describeWeatherCode(weather.weatherCode).label} · Feels like{' '}
                <span className="font-mono tabular-nums">{formatTemperature(weather.feelsLikeC, unit)}</span>
              </p>
            </div>
          </div>
        ) : (
          <p className={`py-3 text-xs ${MUTED}`}>{loading ? 'Loading weather…' : 'Weather unavailable'}</p>
        )}
        {(air || !loading) && <AqiPill air={air} now={now} />}
      </div>

      {weather && (
        <>
          <dl className="grid grid-cols-3 gap-2 text-xs">
            {[
              ['Humidity', weather.humidityPct !== null ? `${Math.round(weather.humidityPct)}%` : 'Unknown'],
              ['Wind', weather.windKmh !== null ? `${Math.round(weather.windKmh)} km/h` : 'Unknown'],
              ['Max UV', uv !== null ? uv.toFixed(1) : 'Unknown'],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className={MUTED}>{label}</dt>
                <dd className={`mt-0.5 font-mono font-semibold tabular-nums ${PRIMARY}`}>{value}</dd>
              </div>
            ))}
          </dl>
          <ForecastStrip weather={weather} unit={unit} now={now} />
          {isStaleReading(weather, now) && !loading && (
            <p className="text-[11px] text-[#B45309] dark:text-[#F59E0B]">
              Saved weather from {formatUpdatedAgo(weather.fetchedAt, now)}
            </p>
          )}
        </>
      )}
    </div>
  );
};

export const WeatherAttribution: React.FC = () => (
  <p className={`text-[11px] ${MUTED}`}>
    <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer" className="underline">
      Weather data by Open-Meteo
    </a>{' '}
    (
    <a
      href="https://creativecommons.org/licenses/by/4.0/"
      target="_blank"
      rel="noopener noreferrer"
      className="underline"
    >
      CC BY 4.0
    </a>
    ). Air quality from CAMS, using the European AQI.
  </p>
);

/** Live weather card for the destination profile. */
export const DestinationWeatherCard: React.FC<{ destination: Destination }> = ({ destination }) => {
  const unit = useTemperatureUnit();
  const { data, loading, now } = useWeather([destination]);
  return (
    <section
      aria-label={`Live weather in ${destination.city}`}
      className="space-y-3 rounded-[16px] border border-[#E2DDD5] p-4 dark:border-[#332F2A]"
    >
      <h3 className={`text-sm font-bold ${PRIMARY}`}>Weather now</h3>
      {hasWeatherCoordinates(destination) ? (
        <WeatherDetails entry={data[destination.id]} unit={unit} now={now} loading={loading} />
      ) : (
        <p className={`text-xs ${MUTED}`}>Weather unavailable: this city has no map coordinates yet.</p>
      )}
      <WeatherAttribution />
    </section>
  );
};
