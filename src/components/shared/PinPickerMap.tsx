import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import { MapPin, MapPinOff } from 'lucide-react';

interface PinPickerMapProps {
  lat?: number;
  lng?: number;
  fallbackCenter?: { lat: number; lng: number };
  fallbackZoom?: number;
  /** Closest zoom applied when a pin is set. */
  pinZoom?: number;
  onChange: (coords: { lat: number; lng: number } | null) => void;
}

export const PinPickerMap: React.FC<PinPickerMapProps> = ({
  lat,
  lng,
  fallbackCenter,
  fallbackZoom = 13,
  pinZoom = 14,
  onChange,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const hasPin =
    lat !== undefined &&
    lng !== undefined &&
    !Number.isNaN(lat) &&
    !Number.isNaN(lng);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialLat = hasPin ? lat! : fallbackCenter?.lat ?? 18.7968;
    const initialLng = hasPin ? lng! : fallbackCenter?.lng ?? 98.9675;

    const map = L.map(containerRef.current, {
      center: [initialLat, initialLng],
      zoom: hasPin ? pinZoom + 1 : fallbackZoom,
      zoomControl: true,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      onChangeRef.current({
        lat: Number(e.latlng.lat.toFixed(5)),
        lng: Number(e.latlng.lng.toFixed(5)),
      });
    });

    mapRef.current = map;

    const timer = window.setTimeout(() => {
      map.invalidateSize();
    }, 80);

    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || hasPin || !fallbackCenter) return;
    map.setView([fallbackCenter.lat, fallbackCenter.lng], fallbackZoom, { animate: false });
  }, [fallbackCenter?.lat, fallbackCenter?.lng, hasPin]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (hasPin) {
      const icon = L.divIcon({
        className: 'we-map-marker-wrapper',
        html: '<div class="we-map-pill we-map-pill-active"><span class="we-map-pill-dot" style="background:#FFFFFF;"></span><span>Pin</span></div>',
        iconSize: [0, 0],
        iconAnchor: [24, 14],
      });

      if (markerRef.current) {
        markerRef.current.setLatLng([lat!, lng!]);
      } else {
        markerRef.current = L.marker([lat!, lng!], { icon }).addTo(map);
      }
      map.setView([lat!, lng!], Math.max(map.getZoom(), pinZoom), { animate: false });
    } else if (markerRef.current) {
      map.removeLayer(markerRef.current);
      markerRef.current = null;
    }
  }, [hasPin, lat, lng]);

  return (
    <div className="space-y-2 rounded-[12px] border border-[#E2DDD5] bg-[#EFECE6]/60 p-3 dark:border-[#332F2A] dark:bg-[#2A2723]/60">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1C1917] dark:text-[#F5F2EB]">
          <MapPin className="h-3.5 w-3.5 text-[#2F5D50] dark:text-[#52947E]" strokeWidth={1.5} />
          {hasPin ? (
            <span className="font-mono tabular-nums">
              Pinned at {lat!.toFixed(5)}, {lng!.toFixed(5)}
            </span>
          ) : (
            'Unpinned — click anywhere on the map to set exact coordinates'
          )}
        </span>
        {hasPin && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="we-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-[11px]"
          >
            <MapPinOff className="h-3 w-3" strokeWidth={1.5} />
            Clear pin
          </button>
        )}
      </div>
      <div
        ref={containerRef}
        data-testid="pin-picker-map"
        className="h-44 w-full overflow-hidden rounded-[10px] border border-[#E2DDD5] dark:border-[#332F2A]"
      />
      <p className="text-[11px] text-[#57534E] dark:text-[#A8A29E]">
        Coordinates are never guessed automatically. Leave unpinned if you only want to save notes and links for now.
      </p>
    </div>
  );
};
