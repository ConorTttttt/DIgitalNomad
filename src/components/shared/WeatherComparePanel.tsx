import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, RefreshCw, X } from 'lucide-react';
import { useNomad } from '../../context/NomadContext';
import { useTemperatureUnit, useWeather } from '../../hooks/useWeather';
import {
  averageRainProbability,
  formatUpdatedAgo,
  hasWeatherCoordinates,
  setTemperatureUnit,
  sortByWeather,
  type WeatherSort,
} from '../../services/weatherService';
import { WeatherAttribution, WeatherDetails } from './WeatherDisplay';

const MAX_CITIES = 6;
const DEFAULT_CITIES = 4;

const SORTS: { id: WeatherSort; label: string }[] = [
  { id: 'warmest', label: 'Warmest' },
  { id: 'lowest_rain', label: 'Lowest Rain' },
  { id: 'cleanest_air', label: 'Cleanest Air (AQI)' },
];

const MUTED = 'text-[#57534E] dark:text-[#A8A29E]';
const PRIMARY = 'text-[#1C1917] dark:text-[#F5F2EB]';

export const WeatherComparePanel: React.FC<{
  /** Cities to start with, instead of the saved ones. */
  initialIds?: string[];
  onClose: () => void;
}> = ({ initialIds, onClose }) => {
  const { state, allDestinations } = useNomad();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const unit = useTemperatureUnit();

  const available = useMemo(() => allDestinations.filter(hasWeatherCoordinates), [allDestinations]);
  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    if (initialIds) return initialIds.slice(0, MAX_CITIES);
    const saved = available.filter((d) => state.savedDestinationIds.includes(d.id));
    return (saved.length > 0 ? saved.slice(0, MAX_CITIES) : available.slice(0, DEFAULT_CITIES)).map((d) => d.id);
  });
  const [sort, setSort] = useState<WeatherSort | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState('');

  const selected = useMemo(
    () => selectedIds.flatMap((id) => available.find((d) => d.id === id) ?? []),
    [selectedIds, available]
  );
  const { data, loading, failed, now, refresh } = useWeather(selected);
  const sorted = sort ? sortByWeather(selected, data, sort, now) : selected;

  const isFull = selected.length >= MAX_CITIES;
  const search = query.trim().toLowerCase();
  const candidates = available.filter(
    (d) => !selectedIds.includes(d.id) && `${d.city} ${d.country}`.toLowerCase().includes(search)
  );

  // The oldest reading, so the timestamp never overstates how recent the panel is
  const fetchedTimes = selected.flatMap((d) => data[d.id]?.weather?.fetchedAt ?? []);
  const updatedAt = fetchedTimes.length > 0 ? Math.min(...fetchedTimes) : null;

  useEffect(() => {
    // A native modal dialog handles Escape, focus trapping and returning focus
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="weather-compare-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="we-card m-auto max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-6xl overflow-hidden p-0 backdrop:bg-[#161513]/70"
    >
      <div className={`flex max-h-[92dvh] flex-col ${PRIMARY}`}>
        <header className="space-y-3 border-b border-[#E2DDD5] p-4 sm:px-5 dark:border-[#332F2A]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="weather-compare-title" className="font-display text-lg font-bold">
                Compare Weather
              </h2>
              <p role="status" className={`mt-0.5 text-xs ${MUTED}`}>
                {loading
                  ? 'Updating…'
                  : updatedAt !== null
                    ? `Updated ${formatUpdatedAgo(updatedAt, now)}`
                    : selected.length > 0
                      ? 'Weather unavailable'
                      : 'No cities selected'}
                {failed && !loading && updatedAt !== null && ' · Some data could not be refreshed'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div role="group" aria-label="Temperature unit" className="flex rounded-[10px] bg-[#EFECE6] p-0.5 dark:bg-[#2A2723]">
                {(['C', 'F'] as const).map((u) => (
                  <button
                    key={u}
                    type="button"
                    aria-pressed={unit === u}
                    onClick={() => setTemperatureUnit(u)}
                    className={`rounded-[8px] px-2.5 py-1 font-mono text-xs font-medium ${
                      unit === u ? `bg-[#FFFFFF] shadow-xs dark:bg-[#201E1B] ${PRIMARY}` : MUTED
                    }`}
                  >
                    °{u}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={refresh}
                disabled={loading || selected.length === 0}
                aria-label="Refresh weather"
                className="we-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.5} />
                <span className="hidden sm:inline">Refresh</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close weather comparison"
                className="we-btn-secondary p-1.5"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </div>
          </div>

          <div role="group" aria-label="Sort cities" className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className={MUTED}>Sort</span>
            {SORTS.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={sort === s.id}
                onClick={() => setSort(sort === s.id ? null : s.id)}
                className={`px-3 py-1.5 font-medium ${sort === s.id ? 'we-chip-sage font-semibold' : 'we-chip-neutral'}`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </header>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:px-5">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {selected.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  aria-label={`Remove ${d.city}`}
                  onClick={() => setSelectedIds((ids) => ids.filter((id) => id !== d.id))}
                  className="we-chip-sage inline-flex items-center gap-1 px-3 py-1.5 font-semibold"
                >
                  {d.city}
                  <X className="h-3 w-3" strokeWidth={1.5} />
                </button>
              ))}
              <button
                type="button"
                aria-expanded={pickerOpen}
                onClick={() => setPickerOpen(!pickerOpen)}
                className="we-chip-neutral inline-flex items-center gap-1 px-3 py-1.5 font-medium"
              >
                <Plus className="h-3 w-3" strokeWidth={1.5} />
                Add city
              </button>
              <span className={`font-mono tabular-nums ${MUTED}`}>
                {selected.length}/{MAX_CITIES}
              </span>
            </div>

            {pickerOpen && (
              <div className="space-y-2.5 rounded-[12px] border border-[#E2DDD5] p-3 dark:border-[#332F2A]">
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Find a city or country…"
                  aria-label="Find a city to compare"
                  className="we-input w-full px-3 py-2 text-sm sm:max-w-xs"
                />
                {isFull && <p className={`text-xs ${MUTED}`}>Remove a city to add another.</p>}
                <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto text-xs">
                  {candidates.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      disabled={isFull}
                      title={d.country}
                      onClick={() => setSelectedIds((ids) => [...ids, d.id])}
                      className="we-chip-neutral px-3 py-1.5 font-medium disabled:opacity-50"
                    >
                      {d.city}
                    </button>
                  ))}
                  {candidates.length === 0 && <p className={MUTED}>No matching cities.</p>}
                </div>
              </div>
            )}
          </div>

          {sorted.length === 0 ? (
            <p className={`py-10 text-center text-sm ${MUTED}`}>Add a city to see its weather.</p>
          ) : (
            <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {sorted.map((d) => {
                const entry = data[d.id];
                const rain = entry?.weather ? averageRainProbability(entry.weather, now) : null;
                return (
                  <li key={d.id} className="we-card space-y-3 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="font-display text-sm font-bold">{d.city}</h3>
                        <p className={`text-xs ${MUTED}`}>{d.country}</p>
                      </div>
                      {rain !== null && (
                        <p className={`shrink-0 text-right text-[11px] ${MUTED}`}>
                          Avg rain chance
                          <span className={`block font-mono font-semibold tabular-nums ${PRIMARY}`}>{rain}%</span>
                        </p>
                      )}
                    </div>
                    <WeatherDetails entry={entry} unit={unit} now={now} loading={loading} />
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <footer className="border-t border-[#E2DDD5] px-4 py-2.5 sm:px-5 dark:border-[#332F2A]">
          <WeatherAttribution />
        </footer>
      </div>
    </dialog>
  );
};
