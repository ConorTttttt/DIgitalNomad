import React, { useRef, useState } from 'react';
import { MapPin, Search } from 'lucide-react';
import { searchPlaces, type PlaceMatch } from '../../services/geocodingService';
import { PinPickerMap } from './PinPickerMap';

export interface CityLocation {
  lat: number;
  lng: number;
  /** Known only when a search result was chosen. */
  timeZone: string | null;
}

const MUTED = 'text-[#57534E] dark:text-[#A8A29E]';
const WORLD = { lat: 20, lng: 0 };

/** Finds a city's coordinates. The user always confirms the match; nothing is guessed. */
export const CityLocationPicker: React.FC<{
  city: string;
  countryCode?: string;
  mapCenter?: { lat: number; lng: number };
  value: CityLocation | null;
  onChange: (location: CityLocation | null) => void;
}> = ({ city, countryCode, mapCenter, value, onChange }) => {
  const name = city.trim();
  const [search, setSearch] = useState<{ name: string; matches: PlaceMatch[] | null; error: boolean } | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const latestSearch = useRef(0);
  // Results for a name that has since been edited are not offered
  const current = search?.name === name ? search : null;
  const searching = current !== null && current.matches === null && !current.error;

  const find = async () => {
    const run = ++latestSearch.current;
    setSearch({ name, matches: null, error: false });
    try {
      const matches = await searchPlaces(name, countryCode);
      if (run === latestSearch.current) setSearch({ name, matches, error: false });
    } catch {
      if (run === latestSearch.current) setSearch({ name, matches: null, error: true });
    }
  };

  return (
    <fieldset className="space-y-2.5">
      <legend className="text-xs font-semibold text-[#1C1917] dark:text-[#F5F2EB]">Map location (for weather)</legend>
      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
        <button
          type="button"
          onClick={() => void find()}
          disabled={name.length < 2 || searching}
          className="we-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 disabled:opacity-60"
        >
          <Search className="h-3.5 w-3.5" strokeWidth={1.5} />
          {searching ? 'Searching…' : 'Find location'}
        </button>
        <button
          type="button"
          aria-expanded={mapOpen}
          onClick={() => setMapOpen(!mapOpen)}
          className="we-btn-secondary inline-flex items-center gap-1.5 px-3 py-2"
        >
          <MapPin className="h-3.5 w-3.5" strokeWidth={1.5} />
          {mapOpen ? 'Hide map' : 'Place a pin'}
        </button>
        {value && !mapOpen && (
          <span className={`font-mono tabular-nums ${MUTED}`}>
            {value.lat.toFixed(3)}, {value.lng.toFixed(3)}
          </span>
        )}
      </div>

      <div role="status" className={`text-xs ${MUTED}`}>
        {current?.error && 'Search is unavailable. Try again, or place a pin.'}
        {current?.matches?.length === 0 && `No match for “${name}”. Try another spelling, or place a pin.`}
        {current?.matches && current.matches.length > 0 && 'Choose the right match:'}
      </div>
      {current?.matches && current.matches.length > 0 && (
        <>
          <ul className="space-y-1.5">
            {current.matches.map((m) => {
              const chosen = value?.lat === m.lat && value.lng === m.lng;
              return (
                <li key={m.id}>
                  <button
                    type="button"
                    aria-pressed={chosen}
                    onClick={() => onChange({ lat: m.lat, lng: m.lng, timeZone: m.timeZone })}
                    className={`w-full rounded-[10px] border px-3 py-2 text-left text-xs ${
                      chosen
                        ? 'border-[#2F5D50]/45 bg-[#2F5D50]/10 dark:border-[#52947E]/50 dark:bg-[#52947E]/15'
                        : 'border-[#E2DDD5] hover:bg-[#EFECE6] dark:border-[#332F2A] dark:hover:bg-[#2A2723]'
                    }`}
                  >
                    <span className="font-semibold text-[#1C1917] dark:text-[#F5F2EB]">{m.name}</span>{' '}
                    <span className={MUTED}>{m.region}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <p className={`text-[11px] ${MUTED}`}>
            Place data by{' '}
            <a href="https://www.geonames.org/" target="_blank" rel="noopener noreferrer" className="underline">
              GeoNames
            </a>{' '}
            via Open-Meteo
          </p>
        </>
      )}

      {mapOpen && (
        <PinPickerMap
          lat={value?.lat}
          lng={value?.lng}
          fallbackCenter={mapCenter ?? WORLD}
          fallbackZoom={mapCenter ? 6 : 2}
          pinZoom={10}
          onChange={(coords) => onChange(coords && { ...coords, timeZone: null })}
        />
      )}
    </fieldset>
  );
};
