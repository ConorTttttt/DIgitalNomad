import React, { useEffect, useRef, useState } from 'react';
import { Check, MapPin, Plus, Search, X } from 'lucide-react';
import { useNomad } from '../../context/NomadContext';
import {
  findSavedMatch,
  pinSavedPlace,
  searchCityPlaces,
  type OsmPlace,
} from '../../services/placeSearchService';
import type { Destination, SavedPlace } from '../../types/nomad';
import { canPlotPlaceOnOpenStreetMap } from '../../utils/googleMapsIntegration';
import { PLACE_CATEGORY_META } from '../shared/StatusText';

const MUTED = 'text-[#57534E] dark:text-[#A8A29E]';
const PRIMARY = 'text-[#1C1917] dark:text-[#F5F2EB]';
const SAGE = 'text-[#2F5D50] dark:text-[#52947E]';

type SearchState =
  | { status: 'idle' | 'searching' | 'error' }
  | { status: 'done'; query: string; results: OsmPlace[] };

interface CityPlaceSearchProps {
  destination: Destination;
  places: SavedPlace[];
  /** An unpinned saved place to find a location for, instead of adding a new place. */
  pinTarget: SavedPlace | null;
  onPinTargetDone: () => void;
  onSaved: (placeId: string) => void;
  onEdit: (place: SavedPlace) => void;
}

/** Searches OpenStreetMap and saves a result, with its category and pin, in one tap. */
export const CityPlaceSearch: React.FC<CityPlaceSearchProps> = ({
  destination,
  places,
  pinTarget,
  onPinTargetDone,
  onSaved,
  onEdit,
}) => {
  const { state, upsertSavedPlace, deleteSavedPlace } = useNomad();
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState<SearchState>({ status: 'idle' });
  const [addedId, setAddedId] = useState<string | null>(null);
  const latest = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const added = places.find((p) => p.id === addedId);

  const run = async (value: string) => {
    if (value.trim().length < 2) return;
    const request = ++latest.current;
    setAddedId(null);
    setSearch({ status: 'searching' });
    try {
      const results = await searchCityPlaces(value, destination);
      if (request === latest.current) setSearch({ status: 'done', query: value.trim(), results });
    } catch {
      if (request === latest.current) setSearch({ status: 'error' });
    }
  };

  const reset = () => {
    latest.current++;
    setQuery('');
    setSearch({ status: 'idle' });
  };

  useEffect(() => {
    if (!pinTarget) return;
    setQuery(pinTarget.name);
    inputRef.current?.focus();
    inputRef.current?.scrollIntoView({ block: 'center' });
    void run(pinTarget.name);
  }, [pinTarget]);

  const pin = (place: SavedPlace, result: OsmPlace) => {
    upsertSavedPlace(pinSavedPlace(place, result));
    onSaved(place.id);
    if (pinTarget) {
      onPinTargetDone();
      reset();
    }
  };

  const add = (result: OsmPlace) => {
    const now = new Date().toISOString();
    const place: SavedPlace = {
      id: `place-${Date.now()}`,
      name: result.name,
      category: result.category,
      country: destination.country,
      city: destination.city,
      destinationId: destination.id,
      neighbourhood: result.neighbourhood,
      address: result.address,
      lat: result.lat,
      lng: result.lng,
      coordinatesOrigin: 'osm_pin',
      providerLinks: [],
      photoUrls: [],
      notes: '',
      priceCurrency: state.preferences.preferredCurrency,
      pricingFrequency: 'unknown',
      datePrices: [],
      tags: [],
      source: 'OpenStreetMap search',
      priority: 'medium',
      status: 'interested',
      collectionIds: [],
      tripIds: [],
      createdAt: now,
      updatedAt: now,
    };
    upsertSavedPlace(place);
    setAddedId(place.id);
    onSaved(place.id);
  };

  const action = (result: OsmPlace) => {
    const match = findSavedMatch(result, places);
    const button = (label: string, Icon: typeof Plus, onClick: () => void) => (
      <button
        type="button"
        aria-label={`${label}: ${result.name}${result.address ? `, ${result.address}` : ''}`}
        onClick={onClick}
        className="we-btn-secondary inline-flex shrink-0 items-center gap-1.5 px-3 py-1.5 text-xs"
      >
        <Icon className="h-3.5 w-3.5" strokeWidth={1.5} /> {label}
      </button>
    );
    if (pinTarget) return button('Use this pin', MapPin, () => pin(pinTarget, result));
    if (!match) return button('Add', Plus, () => add(result));
    if (!canPlotPlaceOnOpenStreetMap(match)) return button('Pin saved place', MapPin, () => pin(match, result));
    return (
      <span className={`inline-flex shrink-0 items-center gap-1 text-xs font-semibold ${SAGE}`}>
        <Check className="h-3.5 w-3.5" strokeWidth={1.5} /> {match.status === 'rejected' ? 'Rejected' : 'Saved'}
      </span>
    );
  };

  return (
    <section aria-label={`Find a place in ${destination.city}`} className="space-y-2">
      {pinTarget && (
        <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-xs ${PRIMARY}`}>
          <p>
            Choose the location of <strong>{pinTarget.name}</strong>
          </p>
          <button type="button" onClick={() => onEdit(pinTarget)} className={`font-semibold hover:underline ${SAGE}`}>
            Place pin by hand
          </button>
          <button
            type="button"
            onClick={() => {
              onPinTargetDone();
              reset();
            }}
            className={`font-semibold hover:underline ${SAGE}`}
          >
            Cancel
          </button>
        </div>
      )}
      <form
        role="search"
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run(query);
        }}
      >
        <div className="relative min-w-0 flex-1">
          <Search
            className={`pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 ${MUTED}`}
            strokeWidth={1.5}
          />
          <input
            ref={inputRef}
            type="text"
            enterKeyHint="search"
            maxLength={120}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label={`Find a hotel, café, gym or sight in ${destination.city}`}
            placeholder="Find a hotel, café, gym or sight…"
            className="we-input w-full py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={query.trim().length < 2 || search.status === 'searching'}
          className="we-btn-primary shrink-0 px-4 py-2 text-xs disabled:opacity-50"
        >
          {search.status === 'searching' ? 'Searching…' : 'Search'}
        </button>
      </form>

      <div aria-live="polite" className="space-y-2">
        {added && (
          <p className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-xs ${PRIMARY}`}>
            <span>
              Added <strong>{added.name}</strong> as {PLACE_CATEGORY_META[added.category].label.toLowerCase()}
            </span>
            <button type="button" onClick={() => onEdit(added)} className={`font-semibold hover:underline ${SAGE}`}>
              Edit
            </button>
            <button
              type="button"
              onClick={() => {
                deleteSavedPlace(added.id);
                setAddedId(null);
              }}
              className={`font-semibold hover:underline ${SAGE}`}
            >
              Undo
            </button>
          </p>
        )}
        {search.status === 'error' && (
          <p className="text-xs text-[#B91C1C] dark:text-[#EF4444]">
            Search is unavailable right now. Try again later, or place the pin by hand.
          </p>
        )}
        {search.status === 'done' && search.results.length === 0 && (
          <p className={`text-xs ${MUTED}`}>
            No match for “{search.query}” near {destination.city}. Try a shorter name, or place the pin by hand. Newer
            and smaller places may be missing.
          </p>
        )}
        {search.status === 'done' && search.results.length > 0 && (
          <div className="rounded-[12px] border border-[#E2DDD5] dark:border-[#332F2A]">
            <ul className="divide-y divide-[#E2DDD5] dark:divide-[#332F2A]">
              {search.results.map((r) => {
                const { icon: Icon, label, color } = PLACE_CATEGORY_META[r.category];
                return (
                  <li key={r.id} className="flex items-center gap-3 p-3 text-xs">
                    <Icon className={`h-4 w-4 shrink-0 ${color}`} strokeWidth={1.5} />
                    <div className="min-w-0 flex-1">
                      <p className={`font-semibold ${PRIMARY}`}>{r.name}</p>
                      <p className={`truncate ${MUTED}`}>{[label, r.address].filter(Boolean).join(' · ')}</p>
                    </div>
                    {action(r)}
                  </li>
                );
              })}
            </ul>
            <div
              className={`flex items-center justify-between gap-3 border-t border-[#E2DDD5] px-3 py-2 text-[11px] dark:border-[#332F2A] ${MUTED}`}
            >
              <span>
                ©{' '}
                <a
                  href="https://www.openstreetmap.org/copyright"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline"
                >
                  OpenStreetMap contributors
                </a>
                , search by Photon
              </span>
              <button
                type="button"
                onClick={() => {
                  if (pinTarget) onPinTargetDone();
                  reset();
                }}
                className="inline-flex items-center gap-1 font-semibold hover:underline"
              >
                <X className="h-3 w-3" strokeWidth={1.5} /> Close results
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
