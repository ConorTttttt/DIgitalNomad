import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  MapPin,
  Search,
} from 'lucide-react';
import {
  createPlacesSessionToken,
  fetchGoogleMapsHealth,
  fetchGooglePlaceDetails,
  fetchPlaceAutocomplete,
  searchGooglePlacesText,
  type GooglePlaceResult,
  type PlaceAutocompleteSuggestion,
} from '../../services/googlePlacesClient';
import { buildGoogleMapsPlaceUrl } from '../../services/accommodationProviders';
import { PLACE_CATEGORY_META, SemanticLabel } from './StatusText';

interface GooglePlacesSearchPanelProps {
  onSelectPlace: (place: GooglePlaceResult) => void;
  locationBias?: { lat: number; lng: number; radiusMeters?: number };
  compact?: boolean;
  actionLabel?: string;
  onManualFallback?: () => void;
}

export const GooglePlacesSearchPanel: React.FC<GooglePlacesSearchPanelProps> = ({
  onSelectPlace,
  locationBias,
  compact = false,
  actionLabel = 'Select place',
  onManualFallback,
}) => {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<PlaceAutocompleteSuggestion[]>([]);
  const [searchResults, setSearchResults] = useState<GooglePlaceResult[]>([]);
  const [loadingAuto, setLoadingAuto] = useState(false);
  const [loadingSearch, setLoadingSearch] = useState(false);
  const [loadingDetailId, setLoadingDetailId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [haltedKey, setHaltedKey] = useState<string | null>(null);

  const sessionTokenRef = useRef<string>(createPlacesSessionToken());
  const lastQueryRef = useRef<string>('');

  useEffect(() => {
    let active = true;
    fetchGoogleMapsHealth().then(({ googleMapsConfigured }) => {
      if (active) setConfigured(googleMapsConfigured);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (!configured || trimmed.length < 2) {
      setSuggestions([]);
      return;
    }
    if (haltedKey === trimmed || lastQueryRef.current === trimmed) {
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoadingAuto(true);
      setError('');
      lastQueryRef.current = trimmed;
      const res = await fetchPlaceAutocomplete({
        input: trimmed,
        sessionToken: sessionTokenRef.current,
        locationBias,
        signal: controller.signal,
      });
      setLoadingAuto(false);

      if (res.error === 'aborted') return;
      if (!res.ok) {
        if (res.configured === false) {
          setConfigured(false);
          return;
        }
        if (res.status === 429 || res.status === 403 || res.status === 400) {
          setHaltedKey(trimmed);
        }
        setError(res.error || 'Unable to fetch suggestions.');
        setSuggestions([]);
        return;
      }
      setSuggestions(res.data || []);
    }, 320);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, configured, locationBias, haltedKey]);

  const handleChooseSuggestion = async (item: PlaceAutocompleteSuggestion) => {
    setError('');
    setLoadingDetailId(item.placeId);
    const token = sessionTokenRef.current;
    sessionTokenRef.current = createPlacesSessionToken();

    const res = await fetchGooglePlaceDetails(item.placeId, token);
    setLoadingDetailId(null);

    if (!res.ok || !res.data) {
      if (res.configured === false) setConfigured(false);
      setError(res.error || 'Could not load details for this place.');
      return;
    }

    setSuggestions([]);
    setSearchResults([res.data]);
    onSelectPlace(res.data);
  };

  const handleFullSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setError('Type at least 2 characters to search Google Places.');
      return;
    }
    setError('');
    setLoadingSearch(true);
    setSuggestions([]);

    const res = await searchGooglePlacesText({
      textQuery: trimmed,
      pageSize: compact ? 4 : 6,
      locationBias,
    });
    setLoadingSearch(false);

    if (!res.ok) {
      if (res.configured === false) setConfigured(false);
      setError(res.error || 'Google Places search failed.');
      setSearchResults([]);
      return;
    }

    setSearchResults(res.data || []);
    if ((res.data || []).length === 0) {
      setError('No matching places returned by Google Places.');
    }
  };

  if (configured === null) {
    return (
      <div className="flex items-center gap-2 rounded-[12px] border border-[#E2DDD5] bg-[#EFECE6]/60 px-3 py-2.5 text-xs text-[#57534E] dark:border-[#332F2A] dark:bg-[#2A2723]/60 dark:text-[#A8A29E]">
        <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
        Checking Google Places API availability…
      </div>
    );
  }

  if (!configured) {
    return (
      <div className="rounded-[12px] border border-[#E2DDD5] bg-[#EFECE6]/60 p-3.5 text-xs text-[#57534E] dark:border-[#332F2A] dark:bg-[#2A2723]/60 dark:text-[#A8A29E] space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
            Google Places Search &amp; Autocomplete (Not Configured)
          </p>
          <SemanticLabel tone="grey">API key required</SemanticLabel>
        </div>
        <p className="leading-relaxed">
          Live Google Places API (New) search activates automatically when authorised credentials (
          <code className="rounded bg-[#E2DDD5]/70 px-1 py-0.5 font-mono text-[11px] dark:bg-[#332F2A]">
            GOOGLE_MAPS_API_KEY
          </code>
          ) are configured on the server. NomadHQ never fabricates Place IDs or coordinates.
        </p>
        {onManualFallback && (
          <button
            type="button"
            onClick={onManualFallback}
            className="we-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold"
          >
            Paste a link manually instead
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-[#57534E] dark:text-[#A8A29E]">
          Live search via server proxy
        </span>
        <SemanticLabel tone="green">Places API (New) Active</SemanticLabel>
      </div>

      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#57534E] dark:text-[#A8A29E]" strokeWidth={1.5} />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (haltedKey) setHaltedKey(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleFullSearch();
              }
            }}
            placeholder="Search cafés, coworking, gyms, or apartments…"
            aria-label="Search Google Places"
            className="we-input w-full py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <button
          type="button"
          onClick={() => void handleFullSearch()}
          disabled={loadingSearch || query.trim().length < 2}
          className="we-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs disabled:opacity-50 whitespace-nowrap"
        >
          {loadingSearch ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
          ) : (
            <Search className="h-3.5 w-3.5" strokeWidth={1.5} />
          )}
          Search
        </button>
      </div>

      {loadingAuto && (
        <p className="flex items-center gap-1.5 text-[11px] text-[#57534E] dark:text-[#A8A29E]">
          <Loader2 className="h-3 w-3 animate-spin" strokeWidth={1.5} /> Loading Google Places suggestions…
        </p>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-[10px] border border-[#B45309]/25 bg-[#B45309]/10 px-3 py-2 text-xs text-[#B45309] dark:border-[#F59E0B]/30 dark:bg-[#F59E0B]/15 dark:text-[#F59E0B]">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" strokeWidth={1.5} />
          <span>{error}</span>
        </div>
      )}

      {suggestions.length > 0 && (
        <div
          role="listbox"
          aria-label="Google Places autocomplete suggestions"
          className="divide-y divide-[#E2DDD5] rounded-[12px] border border-[#E2DDD5] bg-[#FFFFFF] shadow-xs dark:divide-[#332F2A] dark:border-[#332F2A] dark:bg-[#201E1B]"
        >
          {suggestions.map((item) => (
            <button
              key={item.placeId}
              type="button"
              onClick={() => void handleChooseSuggestion(item)}
              disabled={loadingDetailId === item.placeId}
              className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-xs hover:bg-[#EFECE6]/70 dark:hover:bg-[#2A2723]/70 transition-colors duration-150 ease-out"
            >
              <div className="min-w-0">
                <p className="font-semibold text-[#1C1917] dark:text-[#F5F2EB] truncate">
                  {item.mainText}
                </p>
                {item.secondaryText && (
                  <p className="text-[11px] text-[#57534E] dark:text-[#A8A29E] truncate">
                    {item.secondaryText}
                  </p>
                )}
              </div>
              <span className="shrink-0 text-[11px] font-semibold text-[#2F5D50] dark:text-[#52947E]">
                {loadingDetailId === item.placeId ? 'Loading…' : 'Use'}
              </span>
            </button>
          ))}
          <div className="flex items-center justify-end gap-2 bg-[#EFECE6]/60 px-3 py-1.5 text-[11px] text-[#57534E] dark:bg-[#2A2723]/60 dark:text-[#A8A29E]">
            <span className="font-semibold tracking-tight">Powered by Google</span>
          </div>
        </div>
      )}

      {searchResults.length > 0 && (
        <div className="space-y-2">
          {searchResults.map((place) => {
            const catMeta = PLACE_CATEGORY_META[place.suggestedCategory];
            const mapsUrl =
              place.googleMapsUri ||
              buildGoogleMapsPlaceUrl({
                name: place.name,
                city: place.city,
                country: place.country,
                googlePlaceId: place.placeId,
              });

            return (
              <div
                key={place.placeId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[#E2DDD5] bg-[#EFECE6]/60 p-3 text-xs dark:border-[#332F2A] dark:bg-[#2A2723]/60"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-[#2F5D50] dark:text-[#52947E] shrink-0" strokeWidth={1.5} />
                    <span className="font-bold text-[#1C1917] dark:text-[#F5F2EB]">{place.name}</span>
                    <span className="rounded-full bg-[#FFFFFF] border border-[#E2DDD5] px-2 py-0.5 text-[10px] font-medium text-[#57534E] dark:bg-[#201E1B] dark:border-[#332F2A] dark:text-[#A8A29E]">
                      {catMeta.label}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#57534E] dark:text-[#A8A29E]">
                    {place.formattedAddress || [place.city, place.country].filter(Boolean).join(', ')}
                  </p>
                  <p className="mt-0.5 text-[10px] font-mono text-[#57534E]/80 dark:text-[#A8A29E]/80">
                    Verified Place ID: {place.placeId}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#57534E] hover:text-[#1C1917] dark:text-[#A8A29E] dark:hover:text-[#F5F2EB]"
                  >
                    Maps <ExternalLink className="h-3 w-3" strokeWidth={1.5} />
                  </a>
                  <button
                    type="button"
                    onClick={() => onSelectPlace(place)}
                    className="we-btn-primary inline-flex items-center gap-1 px-3 py-1.5 text-xs"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                    {actionLabel}
                  </button>
                </div>
              </div>
            );
          })}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#E2DDD5] bg-[#EFECE6]/60 px-3 py-1.5 text-[11px] text-[#57534E] dark:border-[#332F2A] dark:bg-[#2A2723]/60 dark:text-[#A8A29E]">
            <span className="font-semibold tracking-tight">Powered by Google</span>
            <span className="flex items-center gap-2">
              <a
                href="https://maps.google.com/help/terms_maps/?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-[#1C1917] dark:hover:text-[#F5F2EB]"
              >
                Google Maps Terms
              </a>
              <span>·</span>
              <a
                href="https://policies.google.com/privacy?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-[#1C1917] dark:hover:text-[#F5F2EB]"
              >
                Privacy Policy
              </a>
            </span>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#57534E] dark:text-[#A8A29E]">
        <span>
          <strong className="font-semibold text-[#1C1917] dark:text-[#F5F2EB]">Powered by Google</strong> · Selecting a place saves its durable Place ID and official Google Maps link locally without caching Google Places address or coordinate data on OpenStreetMap.
        </span>
        <span className="flex items-center gap-2 shrink-0">
          <a
            href="https://maps.google.com/help/terms_maps/?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-[#1C1917] dark:hover:text-[#F5F2EB]"
          >
            Terms
          </a>
          <span>·</span>
          <a
            href="https://policies.google.com/privacy?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-[#1C1917] dark:hover:text-[#F5F2EB]"
          >
            Privacy
          </a>
        </span>
      </div>
    </div>
  );
};
