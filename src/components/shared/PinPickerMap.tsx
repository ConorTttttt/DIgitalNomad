import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import { MapPin, MapPinOff } from 'lucide-react';

interface PinPickerMapProps {
  lat?: number;
  lng?: number;
  fallbackCenter?: { lat: number; lng: number };
  onChange: (coords: { lat: number; lng: number } | null) => void;
}

export const PinPickerMap: React.FC<PinPickerMapProps> = ({
  lat,
  lng,
  fallbackCenter,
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

  // Initialise Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialLat = hasPin ? lat! : fallbackCenter?.lat ?? 18.7968;
    const initialLng = hasPin ? lng! : fallbackCenter?.lng ?? 98.9675;

    const map = L.map(containerRef.current, {
      center: [initialLat, initialLng],
      zoom: hasPin ? 15 : 13,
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

  // Re-centre when fallback city changes and no pin is placed yet
  useEffect(() => {
    const map = mapRef.current;
    if (!map || hasPin || !fallbackCenter) return;
    map.setView([fallbackCenter.lat, fallbackCenter.lng], 13, { animate: false });
  }, [fallbackCenter?.lat, fallbackCenter?.lng, hasPin]);

  // Update marker position when coordinates change
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (hasPin) {
      const icon = L.divIcon({
        className: 'nomadhq-pin-picker-marker',
        html: '<div style="width:26px;height:26px;border-radius:9999px;background:#0D9488;border:3px solid #ffffff;box-shadow:0 3px 10px rgba(15,30,54,0.35);"></div>',
        iconSize: [26, 26],
        iconAnchor: [13, 13],
      });

      if (markerRef.current) {
        markerRef.current.setLatLng([lat!, lng!]);
      } else {
        markerRef.current = L.marker([lat!, lng!], { icon }).addTo(map);
      }
      map.setView([lat!, lng!], Math.max(map.getZoom(), 14), { animate: false });
    } else if (markerRef.current) {
      map.removeLayer(markerRef.current);
      markerRef.current = null;
    }
  }, [hasPin, lat, lng]);

  return (
    <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
          <MapPin className="h-3.5 w-3.5 text-teal-600" />
          {hasPin
            ? `Pinned at ${lat!.toFixed(5)}, ${lng!.toFixed(5)}`
            : 'Unpinned — click anywhere on the map to set exact coordinates'}
        </span>
        {hasPin && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
          >
            <MapPinOff className="h-3 w-3" />
            Clear pin
          </button>
        )}
      </div>
      <div
        ref={containerRef}
        data-testid="pin-picker-map"
        className="h-44 w-full overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700"
      />
      <p className="text-[11px] text-slate-500 dark:text-slate-400">
        Coordinates are never guessed automatically. Leave unpinned if you only want to save notes and links for now.
      </p>
    </div>
  );
};
