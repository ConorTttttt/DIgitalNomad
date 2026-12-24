import React, { useEffect, useState } from 'react';
import { useTemperatureUnit } from '../../hooks/useWeather';
import { climateFlags, fetchClimate, type ClimateAverages } from '../../services/climateService';
import { formatTemperature, hasWeatherCoordinates } from '../../services/weatherService';
import type { Destination } from '../../types/nomad';
import { HEADING, MUTED, STRONG } from './formParts';
import { SemanticLabel } from './StatusText';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** What each month has actually been like, from measured weather. */
export const ClimateTable: React.FC<{ city: Destination }> = ({ city }) => {
  const unit = useTemperatureUnit();
  const located = hasWeatherCoordinates(city);
  const [climate, setClimate] = useState<ClimateAverages | null | 'loading'>('loading');

  useEffect(() => {
    if (!located) return;
    let current = true;
    setClimate('loading');
    void fetchClimate({ id: city.id, lat: city.lat, lng: city.lng }).then((c) => current && setClimate(c));
    return () => {
      current = false;
    };
  }, [city.id, city.lat, city.lng, located]);

  if (!located || climate === null || climate === 'loading') {
    return (
      <p role="status" className={`text-xs ${MUTED}`}>
        {!located
          ? 'Monthly averages need a map location for this city.'
          : climate === 'loading'
            ? 'Loading monthly averages…'
            : 'Monthly averages are unavailable right now.'}
      </p>
    );
  }
  const wettest = Math.max(...climate.months.map((m) => m.rainMm), 1);
  return (
    <section className="space-y-2">
      <h3 className={HEADING}>
        Measured averages, {climate.fromYear}–{climate.toYear}
      </h3>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className={MUTED}>
            <tr>
              <th className="py-1.5 pr-3 font-medium">Month</th>
              <th className="py-1.5 pr-3 font-medium">Low–high</th>
              <th className="py-1.5 pr-3 font-medium">Rain</th>
              <th className="py-1.5 font-medium">Watch for</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2DDD5] dark:divide-[#332F2A]">
            {climate.months.map((m) => (
              <tr key={m.month}>
                <th scope="row" className={`py-1.5 pr-3 font-semibold ${STRONG}`}>
                  {MONTHS[m.month - 1]}
                </th>
                <td className={`whitespace-nowrap py-1.5 pr-3 font-mono tabular-nums ${STRONG}`}>
                  {formatTemperature(m.lowC, unit)}–{formatTemperature(m.highC, unit, true)}
                </td>
                <td className={`py-1.5 pr-3 font-mono tabular-nums ${STRONG}`}>
                  <span className="flex items-center gap-2">
                    <span className="w-14 whitespace-nowrap">{Math.round(m.rainMm)} mm</span>
                    <span aria-hidden className="hidden h-1.5 w-24 sm:block">
                      <span className="block h-full rounded-full bg-[#2F5D50] dark:bg-[#52947E]" style={{ width: `${(m.rainMm / wettest) * 100}%` }} />
                    </span>
                  </span>
                </td>
                <td className="py-1.5">
                  <span className="flex flex-wrap gap-1">
                    {climateFlags(m).map((f) => (
                      <SemanticLabel key={f} tone="amber">
                        {f}
                      </SemanticLabel>
                    ))}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={`text-[11px] ${MUTED}`}>
        <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer" className="underline">
          Weather data by Open-Meteo
        </a>{' '}
        (CC BY 4.0). Smoke, typhoons and crowds are not included, so read the seasonal notes too.
      </p>
    </section>
  );
};
