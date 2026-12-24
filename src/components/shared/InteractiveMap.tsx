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
  routePlaceIds?: string[]; // Optional ordered route polyline (e.g., lifestyle plan or trip)
  heightClass?: string;
  showWalkingFilter?: boolean;
  centerOverride?: { lat: number; lng: number; zoom?: number };
}

export const InteractiveMap: React.FC<InteractiveMapProps> = ({
  places,
  theme,
  selectedPlaceId,
  onSelectPlace,
  routePlaceIds,
  heightClass = 'h-[460px]',
  showWalkingFilter = true,
  centerOverride,
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  const [categoryFilter, setCategoryFilter] = useState<PlaceCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [walkRadiusMin, setWalkRadiusMin] = useState<number>(15); // 5, 10, 15, 20 min
  const [geoMessage, setGeoMessage] = useState<string>('');
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);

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
    ['apartment', 'hotel', 'hostel', 'coliving'].includes(selectedPlace.category) &&
    canPlotPlaceOnOpenStreetMap(selectedPlace);

  // Walking radius in km (~4.8 km/h adjusted by 1.25 street factor => ~0.064 km/min straight-line)
  const walkRadiusKm = (walkRadiusMin / 60) * (4.8 / 1.25);

  const nearbyFacilities = useMemo(() => {
    if (!isAccommodationSelected || !selectedPlace || !canPlotPlaceOnOpenStreetMap(selectedPlace)) return [];
    const targetCats: PlaceCategory[] = [
      'coworking',
      'gym',
      'supermarket',
      'cafe',
      'restaurant',
      'hospital',
      'pharmacy',
      'transport_station',
    ];
    return places
      .filter(
        (p) =>
          p.id !== selectedPlace.id &&
          canPlotPlaceOnOpenStreetMap(p) &&
          targetCats.includes(p.category)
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

  // Render markers, walking circle, user pin, and optional route lines
  useEffect(() => {
    const map = mapInstanceRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();

    // Walking radius ring when an accommodation is focused
    if (isAccommodationSelected && showWalkingFilter && selectedPlace && canPlotPlaceOnOpenStreetMap(selectedPlace)) {
      L.circle([selectedPlace.lat!, selectedPlace.lng!], {
        radius: walkRadiusKm * 1000,
        color: '#0D9488',
        weight: 1.5,
        dashArray: '6 4',
        fillColor: '#14B8A6',
        fillOpacity: 0.1,
      }).addTo(layer);
    }

    // Optional route polyline (e.g., Lifestyle Plan or Trip itinerary)
    if (routePlaceIds && routePlaceIds.length >= 2) {
      const coords = routePlaceIds
        .map((id) => places.find((p) => p.id === id))
        .filter((p): p is SavedPlace => Boolean(p && canPlotPlaceOnOpenStreetMap(p)))
        .map((p) => [p.lat!, p.lng!] as [number, number]);
      if (coords.length >= 2) {
        L.polyline(coords, {
          color: '#0D9488',
          weight: 3,
          opacity: 0.85,
          dashArray: '6 6',
        }).addTo(layer);
      }
    }

    // Category-specific markers
    const bounds: [number, number][] = [];
    for (const p of mappablePlaces) {
      if (p.lat === undefined || p.lng === undefined) continue;
      const meta = PLACE_CATEGORY_META[p.category];
      const isSelected = p.id === selectedPlaceId;
      const size = isSelected ? 34 : 26;
      const icon = L.divIcon({
        className: 'nomadhq-marker',
        html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${meta.hex};border:${isSelected ? '3px solid #FAF9F6' : '2px solid #ffffff'};box-shadow:0 3px 10px rgba(15,30,54,0.35);display:flex;align-items:center;justify-content:center;color:#fff;font-size:11px;font-weight:700;">${meta.label.slice(0, 1)}</div>`,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      });
      const marker = L.marker([p.lat, p.lng], { icon }).addTo(layer);
      marker.bindTooltip(`${p.name} (${meta.label})`, { direction: 'top', offset: [0, -12] });
      marker.on('click', () => {
        onSelectPlace?.(p);
      });
      bounds.push([p.lat, p.lng]);
    }

    if (userCoords) {
      L.circleMarker([userCoords.lat, userCoords.lng], {
        radius: 8,
        color: '#2563EB',
        fillColor: '#3B82F6',
        fillOpacity: 0.9,
        weight: 2,
      })
        .bindTooltip('Your current location')
        .addTo(layer);
    }

    if (selectedPlace && canPlotPlaceOnOpenStreetMap(selectedPlace)) {
      map.setView([selectedPlace.lat!, selectedPlace.lng!], Math.max(map.getZoom(), 14), { animate: true });
    } else if (centerOverride) {
      map.setView([centerOverride.lat, centerOverride.lng], centerOverride.zoom ?? 13);
    } else if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 });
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

  const quickCategories: (PlaceCategory | 'all')[] = [
    'all',
    'apartment',
    'coliving',
    'coworking',
    'gym',
    'cafe',
    'supermarket',
    'hospital',
  ];

  return (
    <div className="space-y-3">
      {/* Map controls toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search mapped places or neighbourhoods…"
            aria-label="Search mapped places"
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleRequestLocation}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <LocateFixed className="h-3.5 w-3.5 text-teal-600" />
            My Location
          </button>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {mappablePlaces.length} mapped
          </span>
        </div>
      </div>

      {/* Category filters */}
      <div className="flex flex-wrap items-center gap-1.5">
        {quickCategories.map((cat) => {
          const active = categoryFilter === cat;
          const label = cat === 'all' ? 'All categories' : PLACE_CATEGORY_META[cat].label;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#0F1E36] text-white dark:bg-teal-600'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {geoMessage && (
        <p className="text-xs text-slate-500 dark:text-slate-400">{geoMessage}</p>
      )}

      {/* Map canvas */}
      <div className="relative overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
        <div
          ref={mapContainerRef}
          data-testid="nomadhq-interactive-map"
          className={`w-full ${heightClass}`}
        />
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-900/90 dark:text-slate-400">
          <span className="flex items-center gap-1.5">
            <Compass className="h-3.5 w-3.5 text-teal-600 shrink-0" />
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
              className="inline-flex items-center gap-1 font-medium text-teal-700 hover:underline dark:text-teal-400 whitespace-nowrap"
            >
              Open in Google Maps
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
        {googlePlaceIdOnlyCount > 0 && (
          <div className="border-t border-slate-200/80 bg-amber-50/70 px-3 py-1.5 text-[11px] text-amber-900 dark:border-slate-800 dark:bg-amber-950/30 dark:text-amber-200">
            {googlePlaceIdOnlyCount} saved place{googlePlaceIdOnlyCount === 1 ? '' : 's'} hold{googlePlaceIdOnlyCount === 1 ? 's' : ''} a Google Place ID reference only — open directly in Google Maps or drop a manual OpenStreetMap pin via Edit Place to plot on this map.
          </div>
        )}
      </div>

      {/* Walking-distance discovery panel when an accommodation is selected */}
      {isAccommodationSelected && showWalkingFilter && selectedPlace && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Footprints className="h-4 w-4 text-teal-600" />
                Nearby facilities around {selectedPlace.name}
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Filter your saved coworking spaces, gyms, supermarkets, cafés, and hospitals by walking radius.
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              {[5, 10, 15, 20].map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => setWalkRadiusMin(mins)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium tabular-nums transition-colors ${
                    walkRadiusMin === mins
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-teal-600 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                  }`}
                >
                  {mins} min
                </button>
              ))}
            </div>
          </div>

          {nearbyFacilities.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              No saved facilities within a {walkRadiusMin}-minute walk. Increase the walking radius or save more nearby places in {selectedPlace.city}.
            </p>
          ) : (
            <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
              {nearbyFacilities.map(({ place, walkingMinutes, drivingMinutes, transitMinutes, distanceKm }) => (
                <div
                  key={place.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => onSelectPlace?.(place)}
                    className="text-left hover:text-teal-700 dark:hover:text-teal-400"
                  >
                    <span className="font-semibold text-slate-900 dark:text-white">{place.name}</span>
                    <span className="mx-1.5 text-slate-400">·</span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {PLACE_CATEGORY_META[place.category].label}
                    </span>
                  </button>
                  <div className="flex items-center gap-3 text-slate-600 dark:text-slate-300 tabular-nums">
                    <span className="font-medium text-teal-700 dark:text-teal-400">
                      {walkingMinutes} min walk
                    </span>
                    <span>{drivingMinutes} min drive</span>
                    <span>{transitMinutes} min transit</span>
                    <span className="text-slate-400">{distanceKm} km</span>
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&origin=${selectedPlace.lat},${selectedPlace.lng}&destination=${place.lat},${place.lng}&travelmode=walking`}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Directions to ${place.name}`}
                      className="inline-flex items-center gap-1 text-teal-700 hover:underline dark:text-teal-400"
                    >
                      <Navigation className="h-3 w-3" />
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
