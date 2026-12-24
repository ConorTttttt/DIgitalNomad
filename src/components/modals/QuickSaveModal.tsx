import React, { useMemo, useState } from 'react';
import { AlertTriangle, Check, Link2, Sparkles, X } from 'lucide-react';
import { useNomad } from '../../context/NomadContext';
import type {
  BookingProviderName,
  CurrencyCode,
  PlaceCategory,
  PricingFrequency,
  SavedPlace,
} from '../../types/nomad';
import {
  findPotentialDuplicates,
  parseExternalLink,
  type ParsedLinkResult,
} from '../../utils/linkParser';
import { PLACE_CATEGORY_META } from '../shared/StatusText';

interface QuickSaveModalProps {
  open: boolean;
  onClose: () => void;
  defaultCity?: string;
  defaultCountry?: string;
  onSaved?: (place: SavedPlace) => void;
}

export const QuickSaveModal: React.FC<QuickSaveModalProps> = ({
  open,
  onClose,
  defaultCity,
  defaultCountry,
  onSaved,
}) => {
  const { state, allDestinations, upsertSavedPlace } = useNomad();

  const [urlInput, setUrlInput] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [error, setError] = useState('');
  const [parsed, setParsed] = useState<ParsedLinkResult | null>(null);

  const [name, setName] = useState('');
  const [category, setCategory] = useState<PlaceCategory>('apartment');
  const [city, setCity] = useState(defaultCity || 'Chiang Mai');
  const [country, setCountry] = useState(defaultCountry || 'Thailand');
  const [neighbourhood, setNeighbourhood] = useState('');
  const [price, setPrice] = useState<string>('');
  const [currency, setCurrency] = useState<CurrencyCode>(state.preferences.preferredCurrency);
  const [frequency, setFrequency] = useState<PricingFrequency>('month');
  const [notes, setNotes] = useState('');
  const [collectionId, setCollectionId] = useState<string>(state.collections[0]?.id || '');
  const [tripId, setTripId] = useState<string>('');
  const [latStr, setLatStr] = useState('');
  const [lngStr, setLngStr] = useState('');

  const duplicates = useMemo(() => {
    if (!name.trim() && !urlInput.trim()) return [];
    return findPotentialDuplicates(
      { name, city, url: urlInput },
      state.savedPlaces
    );
  }, [name, city, urlInput, state.savedPlaces]);

  if (!open) return null;

  const handleExtract = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError('');
    const trimmed = urlInput.trim();
    if (!trimmed) {
      setError('Paste a link from Booking.com, Airbnb, Hostelworld, Google Maps, Reddit, Instagram, or any website.');
      return;
    }

    setExtracting(true);
    try {
      let result: ParsedLinkResult;
      try {
        const res = await fetch('/api/extract-link', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: trimmed }),
        });
        if (res.ok) {
          const data = await res.json();
          result = data.extracted;
        } else {
          const data = await res.json().catch(() => ({}));
          if (res.status === 400 && data.error) {
            setError(data.error);
            setExtracting(false);
            return;
          }
          result = parseExternalLink(trimmed);
        }
      } catch {
        // Offline / local-first fallback
        result = parseExternalLink(trimmed);
      }

      if (!result.valid) {
        setError(result.extractionNote);
        setExtracting(false);
        return;
      }

      setParsed(result);
      if (result.suggestedName) setName(result.suggestedName);
      setCategory(result.suggestedCategory);
      if (result.suggestedCity) setCity(result.suggestedCity);
      if (result.suggestedCountry) setCountry(result.suggestedCountry);
      if (result.lat !== undefined) setLatStr(String(result.lat));
      if (result.lng !== undefined) setLngStr(String(result.lng));
    } finally {
      setExtracting(false);
    }
  };

  const handleConfirmSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Please enter a place name before saving.');
      return;
    }

    const matchedDest = allDestinations.find(
      (d) => d.city.toLowerCase() === city.trim().toLowerCase()
    );

    const now = new Date().toISOString();
    const parsedPrice = price.trim() ? Number(price) : undefined;
    const lat = latStr.trim()
      ? Number(latStr)
      : matchedDest
        ? Number((matchedDest.lat + (Math.random() - 0.5) * 0.012).toFixed(5))
        : undefined;
    const lng = lngStr.trim()
      ? Number(lngStr)
      : matchedDest
        ? Number((matchedDest.lng + (Math.random() - 0.5) * 0.012).toFixed(5))
        : undefined;

    const platform: BookingProviderName = parsed?.platform || 'Other';
    const isAccom = ['apartment', 'hotel', 'hostel', 'coliving'].includes(category);

    const newPlace: SavedPlace = {
      id: `place-${Date.now()}`,
      name: name.trim(),
      category,
      country: country.trim() || matchedDest?.country || 'Unknown',
      city: city.trim() || 'Unknown',
      destinationId: matchedDest?.id,
      neighbourhood: neighbourhood.trim() || undefined,
      lat: lat !== undefined && !Number.isNaN(lat) ? lat : undefined,
      lng: lng !== undefined && !Number.isNaN(lng) ? lng : undefined,
      website: urlInput.trim() || undefined,
      providerLinks: urlInput.trim()
        ? [
            {
              id: `link-${Date.now()}`,
              provider: platform,
              url: urlInput.trim(),
              externalId: parsed?.externalId,
              quotedPrice: parsedPrice,
              currency,
              frequency,
            },
          ]
        : [],
      photoUrls: [],
      notes: notes.trim(),
      price: parsedPrice !== undefined && !Number.isNaN(parsedPrice) ? parsedPrice : undefined,
      priceCurrency: currency,
      pricingFrequency: frequency,
      datePrices: [],
      tags: [platform.toLowerCase().replace(/[^a-z0-9]+/g, '-')],
      source: parsed ? `${parsed.platform} (Quick Save)` : 'Manual Quick Save',
      lastVerifiedDate: now.slice(0, 10),
      priority: 'medium',
      status: 'interested',
      collectionIds: collectionId ? [collectionId] : [],
      tripIds: tripId ? [tripId] : [],
      accommodationDetails: isAccom
        ? {
            accommodationType:
              category === 'coliving'
                ? 'coliving'
                : category === 'hotel'
                  ? 'hotel'
                  : category === 'hostel'
                    ? 'private_hostel'
                    : 'furnished_apartment',
            monthlyPrice: frequency === 'month' ? parsedPrice : undefined,
            weeklyPrice: frequency === 'week' ? parsedPrice : undefined,
            nightlyPrice: frequency === 'night' ? parsedPrice : undefined,
            bookingStatus: 'not_booked',
          }
        : undefined,
      coworkingDetails:
        category === 'coworking'
          ? {
              monthlyMembershipPrice: frequency === 'month' ? parsedPrice : undefined,
              dailyPassPrice: frequency === 'day' ? parsedPrice : undefined,
            }
          : undefined,
      gymDetails:
        category === 'gym'
          ? {
              monthlyPrice: frequency === 'month' ? parsedPrice : undefined,
              dayPassPrice: frequency === 'day' ? parsedPrice : undefined,
            }
          : undefined,
      createdAt: now,
      updatedAt: now,
    };

    upsertSavedPlace(newPlace);
    onSaved?.(newPlace);
    setUrlInput('');
    setParsed(null);
    setName('');
    setPrice('');
    setNotes('');
    setLatStr('');
    setLngStr('');
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-save-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs overflow-y-auto"
    >
      <div className="my-6 w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-[#0F172A]">
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-600/10 text-teal-700 dark:text-teal-400">
              <Link2 className="h-4 w-4" />
            </div>
            <div>
              <h2 id="quick-save-title" className="text-base font-bold text-slate-900 dark:text-white">
                Quick Save Place or Link
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Booking.com, Airbnb, Hostelworld, Agoda, Google Maps, Reddit, Instagram, or direct sites.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Quick Save modal"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Step 1: URL Paste & Extract */}
        <form onSubmit={handleExtract} className="mt-4">
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            Paste external link
            <div className="mt-1.5 flex gap-2">
              <input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://www.booking.com/hotel/th/chiang-mai-nimman-loft.en-gb.html"
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <button
                type="submit"
                disabled={extracting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F1E36] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {extracting ? 'Reading…' : 'Extract'}
              </button>
            </div>
          </label>
        </form>

        {parsed && (
          <div className="mt-3 rounded-lg border border-teal-200 bg-teal-50/70 px-3 py-2 text-xs text-teal-900 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-200">
            <strong>{parsed.platform}</strong> detected
            {parsed.externalId ? ` · ID: ${parsed.externalId}` : ''}. {parsed.extractionNote}
          </div>
        )}

        {error && (
          <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </div>
        )}

        {duplicates.length > 0 && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <div>
              Possible duplicate of <strong>{duplicates[0].name}</strong> ({duplicates[0].city}). You can still save or add this link directly inside the existing place record.
            </div>
          </div>
        )}

        {/* Step 2: Editable Confirmation Form */}
        <form onSubmit={handleConfirmSave} className="mt-4 space-y-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Place name *
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Nimman Loft Apartment"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Category
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as PlaceCategory)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                {Object.entries(PLACE_CATEGORY_META).map(([key, meta]) => (
                  <option key={key} value={key}>
                    {meta.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              City
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Country
              <input
                type="text"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Neighbourhood
              <input
                type="text"
                value={neighbourhood}
                onChange={(e) => setNeighbourhood(e.target.value)}
                placeholder="e.g. Nimman"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </label>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Quoted price
              <input
                type="number"
                min={0}
                step="any"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="e.g. 475"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Currency
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                {(['GBP', 'USD', 'EUR', 'THB', 'VND', 'MYR', 'IDR', 'JPY', 'COP', 'ARS', 'BRL'] as CurrencyCode[]).map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Frequency
              <select
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as PricingFrequency)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value="month">Per month</option>
                <option value="week">Per week</option>
                <option value="night">Per night</option>
                <option value="day">Per day</option>
                <option value="one_off">One-off</option>
                <option value="unknown">Unknown</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Collection
              <select
                value={collectionId}
                onChange={(e) => setCollectionId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value="">No collection</option>
                {state.collections.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Link to trip (optional)
              <select
                value={tripId}
                onChange={(e) => setTripId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value="">Not linked to a trip</option>
                {state.trips.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </label>
          </div>

          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            Personal notes
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Wi-Fi speed check, noise level, desk quality, cancellation notes…"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </label>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-700"
            >
              <Check className="h-4 w-4" />
              Confirm &amp; Save Place
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
