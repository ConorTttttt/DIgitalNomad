import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Compass,
  ExternalLink,
  Footprints,
  LocateFixed,
  Navigation,
  Search,
} from 'lucide-react';
import type { PlaceCategory, SavedPlace } from '../../types/nomad';
import { PLACE_CATEGORY_META } from './StatusText';
import { isPlaceToStay } from '../../utils/cityMap';
import { formatMoney } from '../../utils/budgetEngine';
import {
  estimateTravelTimes,
  haversineDistanceKm,
} from '../../utils/linkParser';
import {
  canPlotPlaceOnOpenStreetMap,
  isValidGooglePlaceId,
} from '../../utils/googleMapsIntegration';
import { buildGoogleMapsPlaceUrl } from '../../services/accommodationProviders';

interface InteractiveMapProps {
  places: SavedPlace[];
  theme: 'light' | 'dark';
  selectedPlaceId?: string;
  onSelectPlace?: (place: SavedPlace) => void;
  routePlaceIds?: string[];
  heightClass?: string;
  showWalkingFilter?: boolean;
  showSearch?: boolean;
  centerOverride?: { lat: number; lng: number; zoom?: number };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildMarkerPillLabel(place: SavedPlace): string {
  const matchTag = place.tags.find((t) => t.toLowerCase().includes('% match'));
  // A price identifies a place to stay; everything else is easier to find by name
  if (isPlaceToStay(place) && place.price !== undefined && place.price > 0) {
    const formatted = formatMoney(place.price, place.priceCurrency);
    return matchTag ? `${formatted} · ${matchTag.replace(' match', '')}` : formatted;
  }
  if (matchTag) {
    return `${place.city || place.name.split(',')[0]} · ${matchTag.replace(' match', '')}`;
  }
  const shortName = place.name.length > 16 ? `${place.name.slice(0, 15)}…` : place.name;
  return shortName;
}

export const InteractiveMap: React.FC<InteractiveMapProps> = ({
  places,
  theme,
  selectedPlaceId,
  onSelectPlace,
  routePlaceIds,
  heightClass = 'h-[460px]',
  showWalkingFilter = true,
  showSearch = true,
  centerOverride,
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  const [chosenCategory, setCategoryFilter] = useState<PlaceCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [walkRadiusMin, setWalkRadiusMin] = useState<number>(15);
  const [geoMessage, setGeoMessage] = useState<string>('');
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);

  // Only categories on this map are offered, so no filter leads to an empty map
  const quickCategories = useMemo<(PlaceCategory | 'all')[]>(() => {
    const present = new Set(places.filter((p) => canPlotPlaceOnOpenStreetMap(p)).map((p) => p.category));
    return ['all', ...(Object.keys(PLACE_CATEGORY_META) as PlaceCategory[]).filter((c) => present.has(c))];
  }, [places]);
  const categoryFilter = quickCategories.includes(chosenCategory) ? chosenCategory : 'all';

  const mappablePlaces = useMemo(
    () =>
      places.filter((p) => {
        if (!canPlotPlaceOnOpenStreetMap(p)) return false;
        if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          return (
            p.name.toLowerCase().includes(q) ||
            p.city.toLowerCase().includes(q) ||
            (p.neighbourhood || '').toLowerCase().includes(q)
          );
        }
        return true;
      }),
    [places, categoryFilter, searchQuery]
  );

  const googlePlaceIdOnlyCount = useMemo(
    () =>
      places.filter(
        (p) => !canPlotPlaceOnOpenStreetMap(p) && isValidGooglePlaceId(p.googlePlaceId)
      ).length,
    [places]
  );

  const selectedPlace = useMemo(
    () => places.find((p) => p.id === selectedPlaceId) || null,
    [places, selectedPlaceId]
  );

  const isAccommodationSelected =
    selectedPlace &&
    isPlaceToStay(selectedPlace) &&
    canPlotPlaceOnOpenStreetMap(selectedPlace);

  const walkRadiusKm = (walkRadiusMin / 60) * (4.8 / 1.25);

  const nearbyFacilities = useMemo(() => {
    if (!isAccommodationSelected || !selectedPlace || !canPlotPlaceOnOpenStreetMap(selectedPlace)) return [];
    return places
      .filter(
        (p) =>
          p.id !== selectedPlace.id &&
          canPlotPlaceOnOpenStreetMap(p) &&
          !isPlaceToStay(p)
      )
      .map((p) => {
        const dist = haversineDistanceKm(selectedPlace.lat!, selectedPlace.lng!, p.lat!, p.lng!);
        const times = estimateTravelTimes(dist);
        return { place: p, ...times };
      })
      .filter((item) => item.walkingMinutes <= walkRadiusMin)
      .sort((a, b) => a.walkingMinutes - b.walkingMinutes);
  }, [isAccommodationSelected, selectedPlace, places, walkRadiusMin]);

  // Initialise Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;
    const defaultLat = centerOverride?.lat ?? mappablePlaces[0]?.lat ?? 18.7968;
    const defaultLng = centerOverride?.lng ?? mappablePlaces[0]?.lng ?? 98.9675;
    const map = L.map(mapContainerRef.current, {
      center: [defaultLat, defaultLng],
      zoom: centerOverride?.zoom ?? 14,
      zoomControl: true,
    });
    mapInstanceRef.current = map;
    markersLayerRef.current = L.layerGroup().addTo(map);

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      tileLayerRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  // Swap tile layer cleanly when theme changes
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const url = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
    tileLayerRef.current = L.tileLayer(url, {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);
  }, [theme]);

  // Render Warm Editorial floating price/match pill markers, walking circle, user pin, and optional route lines
  useEffect(() => {
    const map = mapInstanceRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();

    const sageHex = theme === 'dark' ? '#52947E' : '#2F5D50';

    if (isAccommodationSelected && showWalkingFilter && selectedPlace && canPlotPlaceOnOpenStreetMap(selectedPlace)) {
      L.circle([selectedPlace.lat!, selectedPlace.lng!], {
        radius: walkRadiusKm * 1000,
        color: sageHex,
        weight: 1.5,
        dashArray: '6 4',
        fillColor: sageHex,
        fillOpacity: 0.1,
      }).addTo(layer);
    }

    if (routePlaceIds && routePlaceIds.length >= 2) {
      const coords = routePlaceIds
        .map((id) => places.find((p) => p.id === id))
        .filter((p): p is SavedPlace => Boolean(p && canPlotPlaceOnOpenStreetMap(p)))
        .map((p) => [p.lat!, p.lng!] as [number, number]);
      if (coords.length >= 2) {
        L.polyline(coords, {
          color: sageHex,
          weight: 2.5,
          opacity: 0.85,
          dashArray: '6 6',
        }).addTo(layer);
      }
    }

    const bounds: [number, number][] = [];
    for (const p of mappablePlaces) {
      if (p.lat === undefined || p.lng === undefined) continue;
      const meta = PLACE_CATEGORY_META[p.category];
      const isSelected = p.id === selectedPlaceId;
      const isSavedOrPriority = ['shortlisted', 'booked', 'visited', 'favourite'].includes(p.status);
      const pillVariant = isSelected
        ? 'we-map-pill-active'
        : isSavedOrPriority
          ? 'we-map-pill-saved'
          : 'we-map-pill-surface';
      const dotColor = isSelected ? '#FFFFFF' : isSavedOrPriority ? '#F5F2EB' : meta.hex;
      const pillLabel = escapeHtml(buildMarkerPillLabel(p));

      const icon = L.divIcon({
        className: 'we-map-marker-wrapper',
        html: `<div class="we-map-pill ${pillVariant}"><span class="we-map-pill-dot" style="background:${dotColor};"></span><span>${pillLabel}</span></div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 14],
      });
      const marker = L.marker([p.lat, p.lng], {
        icon,
        zIndexOffset: isSelected ? 600 : isSavedOrPriority ? 200 : 0,
      }).addTo(layer);
      marker.bindTooltip(`${p.name} (${meta.label})`, { direction: 'top', offset: [0, -14] });
      marker.on('click', () => {
        onSelectPlace?.(p);
      });
      bounds.push([p.lat, p.lng]);
    }

    if (userCoords) {
      L.circleMarker([userCoords.lat, userCoords.lng], {
        radius: 7,
        color: '#FFFFFF',
        fillColor: theme === 'dark' ? '#EA580C' : '#C2410C',
        fillOpacity: 1,
        weight: 2.5,
      })
        .bindTooltip('Your current location')
        .addTo(layer);
    }

    if (selectedPlace && canPlotPlaceOnOpenStreetMap(selectedPlace)) {
      map.setView([selectedPlace.lat!, selectedPlace.lng!], Math.max(map.getZoom(), 14), { animate: true });
    } else if (centerOverride) {
      map.setView([centerOverride.lat, centerOverride.lng], centerOverride.zoom ?? 13);
    } else if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [44, 44], maxZoom: 15 });
    } else if (bounds.length === 1) {
      map.setView(bounds[0], 14);
    }
  }, [
    mappablePlaces,
    selectedPlaceId,
    isAccommodationSelected,
    showWalkingFilter,
    walkRadiusKm,
    routePlaceIds,
    userCoords,
    centerOverride,
    theme,
  ]);

  const handleRequestLocation = () => {
    if (!navigator.geolocation) {
      setGeoMessage('Geolocation is not supported in this browser.');
      return;
    }
    setGeoMessage('Requesting permission…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserCoords(coords);
        setGeoMessage('Location updated.');
        mapInstanceRef.current?.setView([coords.lat, coords.lng], 14);
      },
      () => {
        setGeoMessage('Location permission declined or unavailable.');
      },
      { timeout: 8000 }
    );
  };


  return (
    <div className="space-y-3">
      {/* Map controls toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {showSearch && <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#57534E] dark:text-[#A8A29E]" strokeWidth={1.5} />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search mapped places or neighbourhoods…"
            aria-label="Search mapped places"
            className="we-input w-full py-2 pl-9 pr-3 text-sm"
          />
        </div>}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleRequestLocation}
            className="we-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs whitespace-nowrap"
          >
            <LocateFixed className="h-3.5 w-3.5 text-[#2F5D50] dark:text-[#52947E]" strokeWidth={1.5} />
            My Location
          </button>
          <span className="font-mono text-xs text-[#57534E] dark:text-[#A8A29E] tabular-nums">
            {mappablePlaces.length} mapped
          </span>
        </div>
      </div>

      {/* Category filters & legend */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {quickCategories.map((cat) => {
            const active = categoryFilter === cat;
            const label = cat === 'all' ? 'All categories' : PLACE_CATEGORY_META[cat].label;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                  active ? 'we-chip-sage font-semibold' : 'we-chip-neutral'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-3 text-[11px] text-[#57534E] dark:text-[#A8A29E]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#C2410C] dark:bg-[#EA580C]" />
            Selected
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#2F5D50] dark:bg-[#52947E]" />
            Saved / Shortlisted
          </span>
        </div>
      </div>

      {geoMessage && (
        <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">{geoMessage}</p>
      )}

      {/* Map canvas */}
      <div className="we-card relative overflow-hidden">
        <div
          ref={mapContainerRef}
          data-testid="nomadhq-interactive-map"
          className={`w-full ${heightClass}`}
        />
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2DDD5] bg-[#EFECE6]/60 px-3.5 py-2 text-[11px] text-[#57534E] dark:border-[#332F2A] dark:bg-[#2A2723]/70 dark:text-[#A8A29E]">
          <span className="flex items-center gap-1.5">
            <Compass className="h-3.5 w-3.5 text-[#2F5D50] dark:text-[#52947E] shrink-0" strokeWidth={1.5} />
            Local-first interactive map (OpenStreetMap) · Walking &amp; driving times estimated via street-factor distance
          </span>
          {selectedPlace && (
            <a
              href={buildGoogleMapsPlaceUrl({
                name: selectedPlace.name,
                city: selectedPlace.city,
                country: selectedPlace.country,
                lat: canPlotPlaceOnOpenStreetMap(selectedPlace) ? selectedPlace.lat : undefined,
                lng: canPlotPlaceOnOpenStreetMap(selectedPlace) ? selectedPlace.lng : undefined,
                googlePlaceId: selectedPlace.googlePlaceId,
              })}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-[#2F5D50] hover:underline dark:text-[#52947E] whitespace-nowrap"
            >
              Open in Google Maps
              <ExternalLink className="h-3 w-3" strokeWidth={1.5} />
            </a>
          )}
        </div>
        {googlePlaceIdOnlyCount > 0 && (
          <div className="border-t border-[#B45309]/25 bg-[#B45309]/10 px-3.5 py-2 text-[11px] text-[#B45309] dark:border-[#F59E0B]/30 dark:bg-[#F59E0B]/15 dark:text-[#F59E0B]">
            {googlePlaceIdOnlyCount} saved place{googlePlaceIdOnlyCount === 1 ? '' : 's'} hold{googlePlaceIdOnlyCount === 1 ? 's' : ''} a Google Place ID reference only — open directly in Google Maps or drop a manual OpenStreetMap pin via Edit Place to plot on this map.
          </div>
        )}
      </div>

      {/* Walking-distance discovery panel when an accommodation is selected */}
      {isAccommodationSelected && showWalkingFilter && selectedPlace && (
        <div className="we-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="font-display text-sm font-semibold text-[#1C1917] dark:text-[#F5F2EB] flex items-center gap-2">
                <Footprints className="h-4 w-4 text-[#2F5D50] dark:text-[#52947E]" strokeWidth={1.5} />
                Near {selectedPlace.name}
              </h4>
              <p className="text-xs text-[#57534E] dark:text-[#A8A29E] mt-0.5">
                Everything you have saved within this walking time.
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-full bg-[#EFECE6] p-1 dark:bg-[#2A2723]">
              {[5, 10, 15, 20].map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => setWalkRadiusMin(mins)}
                  className={`rounded-full px-2.5 py-1 font-mono text-xs font-medium tabular-nums transition-colors duration-150 ease-out ${
                    walkRadiusMin === mins
                      ? 'we-chip-sage font-semibold'
                      : 'text-[#57534E] hover:text-[#1C1917] dark:text-[#A8A29E] dark:hover:text-[#F5F2EB]'
                  }`}
                >
                  {mins} min
                </button>
              ))}
            </div>
          </div>

          {nearbyFacilities.length === 0 ? (
            <p className="mt-3 text-xs text-[#57534E] dark:text-[#A8A29E]">
              No saved places within a {walkRadiusMin}-minute walk. Increase the walking radius or save more nearby places in {selectedPlace.city}.
            </p>
          ) : (
            <div className="mt-3 divide-y divide-[#E2DDD5] dark:divide-[#332F2A]">
              {nearbyFacilities.map(({ place, walkingMinutes, drivingMinutes, transitMinutes, distanceKm }) => (
                <div
                  key={place.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => onSelectPlace?.(place)}
                    className="text-left group"
                  >
                    <span className="font-semibold text-[#1C1917] group-hover:text-[#2F5D50] dark:text-[#F5F2EB] dark:group-hover:text-[#52947E]">
                      {place.name}
                    </span>
                    <span className="mx-1.5 text-[#57534E] dark:text-[#A8A29E]">·</span>
                    <span className="text-[#57534E] dark:text-[#A8A29E]">
                      {PLACE_CATEGORY_META[place.category].label}
                    </span>
                  </button>
                  <div className="flex items-center gap-3 font-mono text-[#57534E] dark:text-[#A8A29E] tabular-nums">
                    <span className="font-semibold text-[#2F5D50] dark:text-[#52947E]">
                      {walkingMinutes} min walk
                    </span>
                    <span>{drivingMinutes} min drive</span>
                    <span>{transitMinutes} min transit</span>
                    <span>{distanceKm} km</span>
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&origin=${selectedPlace.lat},${selectedPlace.lng}&destination=${place.lat},${place.lng}&travelmode=walking`}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Directions to ${place.name}`}
                      className="inline-flex items-center gap-1 font-sans font-medium text-[#2F5D50] hover:underline dark:text-[#52947E]"
                    >
                      <Navigation className="h-3 w-3" strokeWidth={1.5} />
                      Route
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
