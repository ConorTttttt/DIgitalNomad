import React, { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Plus, Trash2, X } from 'lucide-react';
import { useNomad } from '../../context/NomadContext';
import type {
  AccommodationType,
  BookingProviderName,
  CurrencyCode,
  PlaceCategory,
  PlaceCoordinatesOrigin,
  PlacePriority,
  PlaceStatus,
  PricingFrequency,
  SavedPlace,
} from '../../types/nomad';
import { PLACE_CATEGORY_META, PLACE_STATUS_LABELS } from '../shared/StatusText';
import { isSafeHttpUrl } from '../../utils/linkParser';
import {
  canPlotPlaceOnOpenStreetMap,
  isValidGooglePlaceId,
} from '../../utils/googleMapsIntegration';
import { buildGoogleMapsPlaceUrl } from '../../services/accommodationProviders';
import { PinPickerMap } from '../shared/PinPickerMap';

interface PlaceEditorModalProps {
  open: boolean;
  initialPlace?: SavedPlace | null;
  defaultCategory?: PlaceCategory;
  defaultCity?: string;
  defaultCountry?: string;
  onClose: () => void;
}

export const PlaceEditorModal: React.FC<PlaceEditorModalProps> = ({
  open,
  initialPlace,
  defaultCategory = 'apartment',
  defaultCity = 'Chiang Mai',
  defaultCountry = 'Thailand',
  onClose,
}) => {
  const { state, allDestinations, upsertSavedPlace } = useNomad();

  const [name, setName] = useState(initialPlace?.name || '');
  const [category, setCategory] = useState<PlaceCategory>(initialPlace?.category || defaultCategory);
  const [city, setCity] = useState(initialPlace?.city || defaultCity);
  const [country, setCountry] = useState(initialPlace?.country || defaultCountry);
  const [neighbourhood, setNeighbourhood] = useState(initialPlace?.neighbourhood || '');
  const [address, setAddress] = useState(initialPlace?.address || '');
  const [googlePlaceId, setGooglePlaceId] = useState(initialPlace?.googlePlaceId || '');
  const [lat, setLat] = useState(
    initialPlace && canPlotPlaceOnOpenStreetMap(initialPlace) ? String(initialPlace.lat) : ''
  );
  const [lng, setLng] = useState(
    initialPlace && canPlotPlaceOnOpenStreetMap(initialPlace) ? String(initialPlace.lng) : ''
  );
  const [coordsEditedOrigin, setCoordsEditedOrigin] = useState<PlaceCoordinatesOrigin | null>(null);
  const [price, setPrice] = useState(initialPlace?.price !== undefined ? String(initialPlace.price) : '');
  const [priceCurrency, setPriceCurrency] = useState<CurrencyCode>(
    initialPlace?.priceCurrency || state.preferences.preferredCurrency
  );
  const [pricingFrequency, setPricingFrequency] = useState<PricingFrequency>(
    initialPlace?.pricingFrequency || 'month'
  );
  const [openingHours, setOpeningHours] = useState(initialPlace?.openingHours || '');
  const [status, setStatus] = useState<PlaceStatus>(initialPlace?.status || 'shortlisted');
  const [priority, setPriority] = useState<PlacePriority>(initialPlace?.priority || 'medium');
  const [rating, setRating] = useState<string>(initialPlace?.personalRating ? String(initialPlace.personalRating) : '');
  const [notes, setNotes] = useState(initialPlace?.notes || '');
  const [tagsText, setTagsText] = useState((initialPlace?.tags || []).join(', '));
  const [collectionIds, setCollectionIds] = useState<string[]>(initialPlace?.collectionIds || []);
  const [tripIds, setTripIds] = useState<string[]>(initialPlace?.tripIds || []);
  const [providerLinks, setProviderLinks] = useState(initialPlace?.providerLinks || []);
  const [newLinkProvider, setNewLinkProvider] = useState<BookingProviderName>('Booking.com');
  const [newLinkUrl, setNewLinkUrl] = useState('');
  const [newLinkQuote, setNewLinkQuote] = useState('');

  // Category-specific states
  const [cwDownload, setCwDownload] = useState(
    initialPlace?.coworkingDetails?.downloadMbps ? String(initialPlace.coworkingDetails.downloadMbps) : ''
  );
  const [cw24h, setCw24h] = useState(initialPlace?.coworkingDetails?.access24Hour === true);
  const [cwCallBooths, setCwCallBooths] = useState(initialPlace?.coworkingDetails?.privateCallBooths === true);
  const [cwBackupPower, setCwBackupPower] = useState(initialPlace?.coworkingDetails?.backupElectricity === true);
  const [cwOpenHour, setCwOpenHour] = useState(
    initialPlace?.coworkingDetails?.openHour !== undefined ? String(initialPlace.coworkingDetails.openHour) : '8'
  );
  const [cwCloseHour, setCwCloseHour] = useState(
    initialPlace?.coworkingDetails?.closeHour !== undefined ? String(initialPlace.coworkingDetails.closeHour) : '22'
  );

  const [gym24h, setGym24h] = useState(initialPlace?.gymDetails?.access24Hour === true);
  const [gymFreeWeights, setGymFreeWeights] = useState(initialPlace?.gymDetails?.freeWeights === true);
  const [gymPool, setGymPool] = useState(initialPlace?.gymDetails?.swimmingPool === true);
  const [gymSauna, setGymSauna] = useState(initialPlace?.gymDetails?.sauna === true);
  const [gymAC, setGymAC] = useState(initialPlace?.gymDetails?.airConditioning === true);

  const [accomType, setAccomType] = useState<AccommodationType>(
    initialPlace?.accommodationDetails?.accommodationType || 'furnished_apartment'
  );
  const [accomWifi, setAccomWifi] = useState(
    initialPlace?.accommodationDetails?.internetMbps ? String(initialPlace.accommodationDetails.internetMbps) : ''
  );
  const [accomDesk, setAccomDesk] = useState(initialPlace?.accommodationDetails?.dedicatedWorkspace === true);
  const [accomKitchen, setAccomKitchen] = useState(initialPlace?.accommodationDetails?.kitchen === true);
  const [accomWasher, setAccomWasher] = useState(initialPlace?.accommodationDetails?.washingMachine === true);
  const [accomCoworkingInc, setAccomCoworkingInc] = useState(
    initialPlace?.accommodationDetails?.coworkingIncluded === true
  );
  const [accomGymInc, setAccomGymInc] = useState(initialPlace?.accommodationDetails?.gymIncluded === true);
  const [accomCancel, setAccomCancel] = useState(initialPlace?.accommodationDetails?.cancellationTerms || '');

  const fee = (key: 'cleaningFee' | 'taxesFee' | 'deposit') => String(initialPlace?.accommodationDetails?.[key] ?? '');
  const [accomFees, setAccomFees] = useState({ cleaningFee: fee('cleaningFee'), taxesFee: fee('taxesFee'), deposit: fee('deposit') });

  const [formError, setFormError] = useState('');

  // Re-hydrate every form field whenever the modal opens or target place changes
  useEffect(() => {
    if (!open) return;
    setName(initialPlace?.name || '');
    setCategory(initialPlace?.category || defaultCategory);
    setCity(initialPlace?.city || defaultCity);
    setCountry(initialPlace?.country || defaultCountry);
    setNeighbourhood(initialPlace?.neighbourhood || '');
    setAddress(initialPlace?.address || '');
    setGooglePlaceId(initialPlace?.googlePlaceId || '');
    setLat(initialPlace && canPlotPlaceOnOpenStreetMap(initialPlace) ? String(initialPlace.lat) : '');
    setLng(initialPlace && canPlotPlaceOnOpenStreetMap(initialPlace) ? String(initialPlace.lng) : '');
    setCoordsEditedOrigin(null);
    setPrice(initialPlace?.price !== undefined ? String(initialPlace.price) : '');
    setPriceCurrency(initialPlace?.priceCurrency || state.preferences.preferredCurrency);
    setPricingFrequency(initialPlace?.pricingFrequency || 'month');
    setOpeningHours(initialPlace?.openingHours || '');
    setStatus(initialPlace?.status || 'shortlisted');
    setPriority(initialPlace?.priority || 'medium');
    setRating(initialPlace?.personalRating ? String(initialPlace.personalRating) : '');
    setNotes(initialPlace?.notes || '');
    setTagsText((initialPlace?.tags || []).join(', '));
    setCollectionIds(initialPlace?.collectionIds || []);
    setTripIds(initialPlace?.tripIds || []);
    setProviderLinks(initialPlace?.providerLinks || []);
    setNewLinkProvider('Booking.com');
    setNewLinkUrl('');
    setNewLinkQuote('');

    setCwDownload(
      initialPlace?.coworkingDetails?.downloadMbps
        ? String(initialPlace.coworkingDetails.downloadMbps)
        : ''
    );
    setCw24h(initialPlace?.coworkingDetails?.access24Hour === true);
    setCwCallBooths(initialPlace?.coworkingDetails?.privateCallBooths === true);
    setCwBackupPower(initialPlace?.coworkingDetails?.backupElectricity === true);
    setCwOpenHour(
      initialPlace?.coworkingDetails?.openHour !== undefined
        ? String(initialPlace.coworkingDetails.openHour)
        : '8'
    );
    setCwCloseHour(
      initialPlace?.coworkingDetails?.closeHour !== undefined
        ? String(initialPlace.coworkingDetails.closeHour)
        : '22'
    );

    setGym24h(initialPlace?.gymDetails?.access24Hour === true);
    setGymFreeWeights(initialPlace?.gymDetails?.freeWeights === true);
    setGymPool(initialPlace?.gymDetails?.swimmingPool === true);
    setGymSauna(initialPlace?.gymDetails?.sauna === true);
    setGymAC(initialPlace?.gymDetails?.airConditioning === true);

    setAccomType(initialPlace?.accommodationDetails?.accommodationType || 'furnished_apartment');
    setAccomWifi(
      initialPlace?.accommodationDetails?.internetMbps
        ? String(initialPlace.accommodationDetails.internetMbps)
        : ''
    );
    setAccomDesk(initialPlace?.accommodationDetails?.dedicatedWorkspace === true);
    setAccomKitchen(initialPlace?.accommodationDetails?.kitchen === true);
    setAccomWasher(initialPlace?.accommodationDetails?.washingMachine === true);
    setAccomCoworkingInc(initialPlace?.accommodationDetails?.coworkingIncluded === true);
    setAccomGymInc(initialPlace?.accommodationDetails?.gymIncluded === true);
    setAccomCancel(initialPlace?.accommodationDetails?.cancellationTerms || '');
    setAccomFees({ cleaningFee: fee('cleaningFee'), taxesFee: fee('taxesFee'), deposit: fee('deposit') });
    setFormError('');
  }, [
    open,
    initialPlace,
    defaultCategory,
    defaultCity,
    defaultCountry,
    state.preferences.preferredCurrency,
  ]);

  // Close modal on Escape key
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const matchedDestination = useMemo(
    () =>
      allDestinations.find((d) => d.city.toLowerCase() === city.trim().toLowerCase()) || null,
    [allDestinations, city]
  );

  const parsedLat = lat.trim() !== '' ? Number(lat) : undefined;
  const parsedLng = lng.trim() !== '' ? Number(lng) : undefined;

  if (!open) return null;

  const isAccommodation = ['apartment', 'hotel', 'hostel', 'coliving'].includes(category);

  const addProviderLink = () => {
    if (!newLinkUrl.trim() || !isSafeHttpUrl(newLinkUrl)) {
      setFormError('Provider link must start with https:// or http://');
      return;
    }
    setFormError('');
    setProviderLinks((prev) => [
      ...prev,
      {
        id: `pl-${Date.now()}`,
        provider: newLinkProvider,
        url: newLinkUrl.trim(),
        quotedPrice: newLinkQuote ? Number(newLinkQuote) : undefined,
        currency: priceCurrency,
        frequency: pricingFrequency,
      },
    ]);
    setNewLinkUrl('');
    setNewLinkQuote('');
  };

  const toggleId = (id: string, list: string[], setter: React.Dispatch<React.SetStateAction<string[]>>) => {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFormError('Place name is required.');
      return;
    }

    const matchedDest = allDestinations.find(
      (d) => d.city.toLowerCase() === city.trim().toLowerCase()
    );
    const now = new Date().toISOString();
    const numericPrice = price.trim() !== '' ? Number(price) : undefined;

    const hasLatInput = lat.trim() !== '';
    const hasLngInput = lng.trim() !== '';
    if (hasLatInput !== hasLngInput) {
      setFormError('Please provide both latitude and longitude, or leave both blank if unpinned.');
      return;
    }

    const latNum = hasLatInput ? Number(lat) : undefined;
    const lngNum = hasLngInput ? Number(lng) : undefined;
    if (
      (latNum !== undefined && (Number.isNaN(latNum) || latNum < -90 || latNum > 90)) ||
      (lngNum !== undefined && (Number.isNaN(lngNum) || lngNum < -180 || lngNum > 180))
    ) {
      setFormError('Coordinates must be valid latitude (-90 to 90) and longitude (-180 to 180).');
      return;
    }

    const trimmedPlaceId = googlePlaceId.trim();
    if (trimmedPlaceId && !isValidGooglePlaceId(trimmedPlaceId)) {
      setFormError('Google Place ID must be a valid Place ID (letters, digits, hyphens, or underscores) or left blank.');
      return;
    }

    const place: SavedPlace = {
      id: initialPlace?.id || `place-${Date.now()}`,
      name: name.trim(),
      category,
      country: country.trim() || matchedDest?.country || 'Unknown',
      city: city.trim() || 'Unknown',
      destinationId: matchedDest?.id || initialPlace?.destinationId,
      neighbourhood: neighbourhood.trim() || undefined,
      address: address.trim() || undefined,
      lat: latNum,
      lng: lngNum,
      coordinatesOrigin:
        latNum !== undefined && lngNum !== undefined
          ? coordsEditedOrigin ||
            (initialPlace?.coordinatesOrigin &&
            initialPlace.coordinatesOrigin !== 'google_places_api'
              ? initialPlace.coordinatesOrigin
              : 'user_manual')
          : undefined,
      googlePlaceId: trimmedPlaceId || undefined,
      googleReference: trimmedPlaceId
        ? initialPlace?.googleReference?.placeId === trimmedPlaceId
          ? initialPlace.googleReference
          : {
              placeId: trimmedPlaceId,
              verifiedVia: 'manual',
              linkedAt: now,
            }
        : undefined,
      website: initialPlace?.website,
      providerLinks,
      photoUrls: initialPlace?.photoUrls || [],
      notes: notes.trim(),
      price: numericPrice !== undefined && !Number.isNaN(numericPrice) ? numericPrice : undefined,
      priceCurrency,
      pricingFrequency,
      datePrices: initialPlace?.datePrices || [],
      openingHours: openingHours.trim() || undefined,
      tags: tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      personalRating: rating ? Number(rating) : undefined,
      visitFrequency: initialPlace?.visitFrequency,
      source: initialPlace?.source || 'Personal Entry',
      lastVerifiedDate: now.slice(0, 10),
      priority,
      status,
      collectionIds,
      tripIds,
      coworkingDetails:
        category === 'coworking'
          ? {
              ...initialPlace?.coworkingDetails,
              monthlyMembershipPrice:
                pricingFrequency === 'month'
                  ? numericPrice
                  : initialPlace?.coworkingDetails?.monthlyMembershipPrice,
              dailyPassPrice:
                pricingFrequency === 'day'
                  ? numericPrice
                  : initialPlace?.coworkingDetails?.dailyPassPrice,
              downloadMbps: cwDownload ? Number(cwDownload) : undefined,
              access24Hour: cw24h,
              privateCallBooths: cwCallBooths,
              backupElectricity: cwBackupPower,
              openHour: cw24h ? 0 : Number(cwOpenHour) || 8,
              closeHour: cw24h ? 24 : Number(cwCloseHour) || 22,
            }
          : undefined,
      gymDetails:
        category === 'gym'
          ? {
              ...initialPlace?.gymDetails,
              monthlyPrice:
                pricingFrequency === 'month'
                  ? numericPrice
                  : initialPlace?.gymDetails?.monthlyPrice,
              access24Hour: gym24h,
              freeWeights: gymFreeWeights,
              swimmingPool: gymPool,
              sauna: gymSauna,
              airConditioning: gymAC,
            }
          : undefined,
      accommodationDetails: isAccommodation
        ? {
            ...initialPlace?.accommodationDetails,
            accommodationType: accomType,
            monthlyPrice:
              pricingFrequency === 'month'
                ? numericPrice
                : initialPlace?.accommodationDetails?.monthlyPrice,
            weeklyPrice:
              pricingFrequency === 'week'
                ? numericPrice
                : initialPlace?.accommodationDetails?.weeklyPrice,
            nightlyPrice:
              pricingFrequency === 'night'
                ? numericPrice
                : initialPlace?.accommodationDetails?.nightlyPrice,
            internetMbps: accomWifi ? Number(accomWifi) : undefined,
            dedicatedWorkspace: accomDesk,
            kitchen: accomKitchen,
            washingMachine: accomWasher,
            coworkingIncluded: accomCoworkingInc,
            gymIncluded: accomGymInc,
            cancellationTerms: accomCancel.trim() || undefined,
            ...Object.fromEntries(
              Object.entries(accomFees).map(([key, value]) => [key, value === '' ? undefined : Math.max(0, Number(value) || 0)])
            ),
          }
        : undefined,
      isDemonstration: initialPlace?.isDemonstration,
      createdAt: initialPlace?.createdAt || now,
      updatedAt: now,
    };

    upsertSavedPlace(place);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="place-editor-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#161513]/65 p-4 backdrop-blur-xs overflow-y-auto"
    >
      <div className="we-card my-6 w-full max-w-2xl p-6 shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2DDD5] pb-3 dark:border-[#332F2A]">
          <h2
            id="place-editor-title"
            className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F2EB]"
          >
            {initialPlace ? `Edit ${initialPlace.name}` : 'Add Saved Place'}
          </h2>
          <div className="flex items-center gap-2">
            {name.trim() && (
              <a
                href={buildGoogleMapsPlaceUrl({
                  name: name.trim(),
                  city: city.trim() || undefined,
                  country: country.trim() || undefined,
                  lat: parsedLat !== undefined && !Number.isNaN(parsedLat) ? parsedLat : undefined,
                  lng: parsedLng !== undefined && !Number.isNaN(parsedLng) ? parsedLng : undefined,
                  googlePlaceId: isValidGooglePlaceId(googlePlaceId)
                    ? googlePlaceId.trim()
                    : undefined,
                })}
                target="_blank"
                rel="noopener noreferrer"
                className="we-chip-sage inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold"
              >
                Open in Google Maps
                <ExternalLink className="h-3 w-3" strokeWidth={1.5} />
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close place editor"
              className="rounded-[10px] p-2 text-[#57534E] hover:bg-[#EFECE6] transition-colors duration-150 dark:text-[#A8A29E] dark:hover:bg-[#2A2723]"
            >
              <X className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4 max-h-[75vh] overflow-y-auto pr-1">
          {formError && (
            <div className="rounded-xl border border-[#B91C1C]/25 bg-[#B91C1C]/8 px-3 py-2 text-xs text-[#B91C1C] dark:border-[#EF4444]/30 dark:bg-[#EF4444]/12 dark:text-[#EF4444]">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
              Name *
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="we-input mt-1 w-full px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
              Category
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as PlaceCategory)}
                className="we-input mt-1 w-full px-3 py-2 text-sm"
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
            <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
              City
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="we-input mt-1 w-full px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
              Country
              <input
                type="text"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="we-input mt-1 w-full px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
              Neighbourhood
              <input
                type="text"
                value={neighbourhood}
                onChange={(e) => setNeighbourhood(e.target.value)}
                className="we-input mt-1 w-full px-3 py-2 text-sm"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
              Address
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="we-input mt-1 w-full px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
              Latitude (optional)
              <input
                type="number"
                step="any"
                value={lat}
                onChange={(e) => {
                  setLat(e.target.value);
                  setCoordsEditedOrigin('user_manual');
                }}
                placeholder="Leave blank if unpinned"
                className="we-input mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums"
              />
            </label>
            <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
              Longitude (optional)
              <input
                type="number"
                step="any"
                value={lng}
                onChange={(e) => {
                  setLng(e.target.value);
                  setCoordsEditedOrigin('user_manual');
                }}
                placeholder="Leave blank if unpinned"
                className="we-input mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums"
              />
            </label>
          </div>

          <div className="rounded-xl border border-[#E2DDD5] bg-[#F7F5F0]/70 p-3.5 space-y-2 dark:border-[#332F2A] dark:bg-[#161513]/60">
            <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
              Google Maps Reference — Place ID (separate from your OpenStreetMap pin &amp; personal notes)
              <input
                type="text"
                value={googlePlaceId}
                onChange={(e) => setGooglePlaceId(e.target.value)}
                placeholder="e.g. ChIJ..."
                className="we-input mt-1 w-full px-3 py-2 text-xs font-mono"
              />
            </label>
            {initialPlace?.coordinatesOrigin === 'google_places_api' && (
              <p className="text-[11px] text-[#B45309] dark:text-[#F59E0B]">
                Legacy Google Places coordinates are hidden from OpenStreetMap for Google Maps Platform compliance. Drop a manual OpenStreetMap pin below if you want this place plotted on the local map.
              </p>
            )}
          </div>

          <PinPickerMap
            lat={parsedLat !== undefined && !Number.isNaN(parsedLat) ? parsedLat : undefined}
            lng={parsedLng !== undefined && !Number.isNaN(parsedLng) ? parsedLng : undefined}
            fallbackCenter={
              matchedDestination
                ? { lat: matchedDestination.lat, lng: matchedDestination.lng }
                : undefined
            }
            onChange={(coords) => {
              if (!coords) {
                setLat('');
                setLng('');
                setCoordsEditedOrigin(null);
              } else {
                setLat(String(coords.lat));
                setLng(String(coords.lng));
                setCoordsEditedOrigin('osm_pin');
              }
            }}
          />

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
              Price
              <input
                type="number"
                step="any"
                min={0}
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="we-input mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums"
              />
            </label>
            <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
              Currency
              <select
                value={priceCurrency}
                onChange={(e) => setPriceCurrency(e.target.value as CurrencyCode)}
                className="we-input mt-1 w-full px-3 py-2 text-sm font-mono"
              >
                {(
                  [
                    'GBP',
                    'USD',
                    'EUR',
                    'THB',
                    'VND',
                    'MYR',
                    'IDR',
                    'JPY',
                    'KRW',
                    'TWD',
                    'LKR',
                    'NPR',
                    'COP',
                    'ARS',
                    'BRL',
                  ] as CurrencyCode[]
                ).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
              Frequency
              <select
                value={pricingFrequency}
                onChange={(e) => setPricingFrequency(e.target.value as PricingFrequency)}
                className="we-input mt-1 w-full px-3 py-2 text-sm"
              >
                <option value="month">Month</option>
                <option value="week">Week</option>
                <option value="night">Night</option>
                <option value="day">Day</option>
                <option value="one_off">One-off</option>
                <option value="unknown">Unknown</option>
              </select>
            </label>
            <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
              Status
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as PlaceStatus)}
                className="we-input mt-1 w-full px-3 py-2 text-sm"
              >
                {Object.entries(PLACE_STATUS_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
              Opening hours
              <input
                type="text"
                value={openingHours}
                onChange={(e) => setOpeningHours(e.target.value)}
                placeholder="e.g. 08:00–22:00 or 24/7"
                className="we-input mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums"
              />
            </label>
            <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
              Priority
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as PlacePriority)}
                className="we-input mt-1 w-full px-3 py-2 text-sm"
              >
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </label>
            <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
              Personal rating (1–5)
              <input
                type="number"
                min={1}
                max={5}
                value={rating}
                onChange={(e) => setRating(e.target.value)}
                className="we-input mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums"
              />
            </label>
          </div>

          {/* Category-specific fields */}
          {category === 'coworking' && (
            <div className="rounded-xl border border-[#E2DDD5] bg-[#F7F5F0]/70 p-4 space-y-3 dark:border-[#332F2A] dark:bg-[#161513]/60">
              <p className="font-display text-xs font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
                Coworking details
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block text-xs text-[#57534E] dark:text-[#A8A29E]">
                  Download speed (Mbps)
                  <input
                    type="number"
                    value={cwDownload}
                    onChange={(e) => setCwDownload(e.target.value)}
                    className="we-input mt-1 w-full px-2.5 py-1.5 text-sm font-mono tabular-nums"
                  />
                </label>
                <label className="block text-xs text-[#57534E] dark:text-[#A8A29E]">
                  Opens (hour 0–23)
                  <input
                    type="number"
                    min={0}
                    max={23}
                    value={cwOpenHour}
                    onChange={(e) => setCwOpenHour(e.target.value)}
                    className="we-input mt-1 w-full px-2.5 py-1.5 text-sm font-mono tabular-nums"
                  />
                </label>
                <label className="block text-xs text-[#57534E] dark:text-[#A8A29E]">
                  Closes (hour 1–24)
                  <input
                    type="number"
                    min={1}
                    max={24}
                    value={cwCloseHour}
                    onChange={(e) => setCwCloseHour(e.target.value)}
                    className="we-input mt-1 w-full px-2.5 py-1.5 text-sm font-mono tabular-nums"
                  />
                </label>
              </div>
              <div className="flex flex-wrap gap-4 text-xs text-[#1C1917] dark:text-[#F5F2EB]">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cw24h}
                    onChange={(e) => setCw24h(e.target.checked)}
                    className="accent-[#2F5D50] dark:accent-[#52947E]"
                  />{' '}
                  24-hour access
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cwCallBooths}
                    onChange={(e) => setCwCallBooths(e.target.checked)}
                    className="accent-[#2F5D50] dark:accent-[#52947E]"
                  />{' '}
                  Private call booths
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cwBackupPower}
                    onChange={(e) => setCwBackupPower(e.target.checked)}
                    className="accent-[#2F5D50] dark:accent-[#52947E]"
                  />{' '}
                  Backup electricity
                </label>
              </div>
            </div>
          )}

          {category === 'gym' && (
            <div className="rounded-xl border border-[#E2DDD5] bg-[#F7F5F0]/70 p-4 space-y-2.5 dark:border-[#332F2A] dark:bg-[#161513]/60">
              <p className="font-display text-xs font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
                Gym facilities
              </p>
              <div className="flex flex-wrap gap-4 text-xs text-[#1C1917] dark:text-[#F5F2EB]">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={gym24h}
                    onChange={(e) => setGym24h(e.target.checked)}
                    className="accent-[#2F5D50] dark:accent-[#52947E]"
                  />{' '}
                  24-hour access
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={gymFreeWeights}
                    onChange={(e) => setGymFreeWeights(e.target.checked)}
                    className="accent-[#2F5D50] dark:accent-[#52947E]"
                  />{' '}
                  Free weights
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={gymPool}
                    onChange={(e) => setGymPool(e.target.checked)}
                    className="accent-[#2F5D50] dark:accent-[#52947E]"
                  />{' '}
                  Swimming pool
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={gymSauna}
                    onChange={(e) => setGymSauna(e.target.checked)}
                    className="accent-[#2F5D50] dark:accent-[#52947E]"
                  />{' '}
                  Sauna
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={gymAC}
                    onChange={(e) => setGymAC(e.target.checked)}
                    className="accent-[#2F5D50] dark:accent-[#52947E]"
                  />{' '}
                  Air conditioning
                </label>
              </div>
            </div>
          )}

          {isAccommodation && (
            <div className="rounded-xl border border-[#E2DDD5] bg-[#F7F5F0]/70 p-4 space-y-3 dark:border-[#332F2A] dark:bg-[#161513]/60">
              <p className="font-display text-xs font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
                Accommodation specifics
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block text-xs text-[#57534E] dark:text-[#A8A29E]">
                  Type
                  <select
                    value={accomType}
                    onChange={(e) => setAccomType(e.target.value as AccommodationType)}
                    className="we-input mt-1 w-full px-2.5 py-1.5 text-sm"
                  >
                    <option value="furnished_apartment">Furnished apartment</option>
                    <option value="coliving">Coliving</option>
                    <option value="hotel">Hotel</option>
                    <option value="private_hostel">Private hostel room</option>
                    <option value="hostel_dorm">Hostel dorm</option>
                  </select>
                </label>
                <label className="block text-xs text-[#57534E] dark:text-[#A8A29E]">
                  Internet speed (Mbps)
                  <input
                    type="number"
                    value={accomWifi}
                    onChange={(e) => setAccomWifi(e.target.value)}
                    className="we-input mt-1 w-full px-2.5 py-1.5 text-sm font-mono tabular-nums"
                  />
                </label>
                <label className="block text-xs text-[#57534E] dark:text-[#A8A29E]">
                  Cancellation terms
                  <input
                    type="text"
                    value={accomCancel}
                    onChange={(e) => setAccomCancel(e.target.value)}
                    placeholder="e.g. Free up to 7d"
                    className="we-input mt-1 w-full px-2.5 py-1.5 text-sm"
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {(
                  [
                    ['cleaningFee', 'Cleaning fee'],
                    ['taxesFee', 'Taxes and other fees'],
                    ['deposit', 'Refundable deposit'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="block text-xs text-[#57534E] dark:text-[#A8A29E]">
                    {label} ({priceCurrency})
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={accomFees[key]}
                      onChange={(e) => setAccomFees((f) => ({ ...f, [key]: e.target.value }))}
                      className="we-input mt-1 w-full px-2.5 py-1.5 text-sm font-mono tabular-nums"
                    />
                  </label>
                ))}
              </div>
              <div className="flex flex-wrap gap-4 text-xs text-[#1C1917] dark:text-[#F5F2EB]">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={accomDesk}
                    onChange={(e) => setAccomDesk(e.target.checked)}
                    className="accent-[#2F5D50] dark:accent-[#52947E]"
                  />{' '}
                  Dedicated workspace
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={accomKitchen}
                    onChange={(e) => setAccomKitchen(e.target.checked)}
                    className="accent-[#2F5D50] dark:accent-[#52947E]"
                  />{' '}
                  Kitchen
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={accomWasher}
                    onChange={(e) => setAccomWasher(e.target.checked)}
                    className="accent-[#2F5D50] dark:accent-[#52947E]"
                  />{' '}
                  Washing machine
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={accomCoworkingInc}
                    onChange={(e) => setAccomCoworkingInc(e.target.checked)}
                    className="accent-[#2F5D50] dark:accent-[#52947E]"
                  />{' '}
                  Coworking included
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={accomGymInc}
                    onChange={(e) => setAccomGymInc(e.target.checked)}
                    className="accent-[#2F5D50] dark:accent-[#52947E]"
                  />{' '}
                  Gym included
                </label>
              </div>
            </div>
          )}

          {/* Multiple external provider links */}
          <div className="rounded-xl border border-[#E2DDD5] p-3.5 space-y-2.5 dark:border-[#332F2A]">
            <p className="font-display text-xs font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
              External booking &amp; reference links ({providerLinks.length})
            </p>
            {providerLinks.map((lnk) => (
              <div
                key={lnk.id}
                className="flex items-center justify-between gap-2 text-xs text-[#57534E] dark:text-[#A8A29E]"
              >
                <span className="truncate">
                  <strong className="text-[#1C1917] dark:text-[#F5F2EB]">{lnk.provider}</strong>:{' '}
                  {lnk.url}
                  {lnk.quotedPrice ? (
                    <span className="font-mono tabular-nums">
                      {' '}
                      ({lnk.quotedPrice} {lnk.currency || ''})
                    </span>
                  ) : (
                    ''
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => setProviderLinks((prev) => prev.filter((x) => x.id !== lnk.id))}
                  aria-label={`Remove ${lnk.provider} link`}
                  className="text-[#B91C1C] hover:opacity-80 dark:text-[#EF4444]"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
              </div>
            ))}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
              <select
                value={newLinkProvider}
                onChange={(e) => setNewLinkProvider(e.target.value as BookingProviderName)}
                className="we-input px-2 py-1.5 text-xs"
              >
                <option value="Booking.com">Booking.com</option>
                <option value="Airbnb">Airbnb</option>
                <option value="Hostelworld">Hostelworld</option>
                <option value="Agoda">Agoda</option>
                <option value="Google Maps">Google Maps</option>
                <option value="Direct Website">Direct Website</option>
              </select>
              <input
                type="url"
                value={newLinkUrl}
                onChange={(e) => setNewLinkUrl(e.target.value)}
                placeholder="https://..."
                className="we-input sm:col-span-2 px-2.5 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={addProviderLink}
                className="we-btn-secondary inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                Add Link
              </button>
            </div>
          </div>

          {/* Multi-collection & multi-trip assignment without duplication */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <p className="text-xs font-medium text-[#57534E] dark:text-[#A8A29E] mb-1.5">
                Collections
              </p>
              <div className="flex flex-wrap gap-1.5">
                {state.collections.map((c) => {
                  const active = collectionIds.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => toggleId(c.id, collectionIds, setCollectionIds)}
                      className={`px-3 py-1 text-xs font-medium ${
                        active ? 'we-chip-sage font-semibold' : 'we-chip-neutral'
                      }`}
                    >
                      {c.name}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <p className="text-xs font-medium text-[#57534E] dark:text-[#A8A29E] mb-1.5">Trips</p>
              <div className="flex flex-wrap gap-1.5">
                {state.trips.map((t) => {
                  const active = tripIds.includes(t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => toggleId(t.id, tripIds, setTripIds)}
                      className={`px-3 py-1 text-xs font-medium ${
                        active ? 'we-chip-sage font-semibold' : 'we-chip-neutral'
                      }`}
                    >
                      {t.name}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
              Tags (comma separated)
              <input
                type="text"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                className="we-input mt-1 w-full px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
              Personal notes
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="we-input mt-1 w-full px-3 py-2 text-sm"
              />
            </label>
          </div>

          <div className="flex justify-end gap-2 border-t border-[#E2DDD5] pt-4 dark:border-[#332F2A]">
            <button
              type="button"
              onClick={onClose}
              className="we-btn-secondary px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button type="submit" className="we-btn-primary px-5 py-2 text-sm">
              Save Place
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
