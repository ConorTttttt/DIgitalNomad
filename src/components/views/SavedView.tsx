import React, { useMemo, useState } from 'react';
import {
  Columns,
  Edit3,
  ExternalLink,
  FolderPlus,
  Link2,
  List,
  Map as MapIcon,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { useNomad } from '../../context/NomadContext';
import type { PlaceCategory, PlaceStatus, SavedPlace } from '../../types/nomad';
import {
  PLACE_CATEGORY_META,
  PLACE_STATUS_LABELS,
  SemanticLabel,
} from '../shared/StatusText';
import { InteractiveMap } from '../shared/InteractiveMap';
import { PlaceEditorModal } from '../modals/PlaceEditorModal';
import { GoogleMapsHubPanel } from './GoogleMapsHubPanel';
import {
  convertCurrency,
  formatMoney,
  normalizePriceToMonthly,
} from '../../utils/budgetEngine';
import {
  estimateTravelTimes,
  haversineDistanceKm,
} from '../../utils/linkParser';
import {
  canPlotPlaceOnOpenStreetMap,
  isValidGooglePlaceId,
} from '../../utils/googleMapsIntegration';
import { buildGoogleMapsPlaceUrl } from '../../services/accommodationProviders';

interface SavedViewProps {
  onOpenQuickSave: () => void;
}

export const SavedView: React.FC<SavedViewProps> = ({ onOpenQuickSave }) => {
  const {
    state,
    deleteSavedPlace,
    upsertCollection,
  } = useNomad();

  const [tab, setTab] = useState<'places' | 'map' | 'compare' | 'mymaps'>('places');
  const [search, setSearch] = useState('');
  const [cityFilter, setCityFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState<PlaceCategory | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<PlaceStatus | 'all'>('all');
  const [collectionFilter, setCollectionFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'price_asc' | 'rating_desc'>('newest');

  const [selectedMapPlaceId, setSelectedMapPlaceId] = useState<string>(
    state.savedPlaces[0]?.id || ''
  );
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingPlace, setEditingPlace] = useState<SavedPlace | null>(null);
  const [newCollectionName, setNewCollectionName] = useState('');

  // Comparison states
  const [compareType, setCompareType] = useState<'accommodation' | 'coworking' | 'gym' | 'cafe' | 'other'>('accommodation');
  const [referencePlaceId, setReferencePlaceId] = useState<string>(
    state.savedPlaces.find((p) => p.category === 'gym')?.id || ''
  );

  const cities = useMemo(
    () => Array.from(new Set(state.savedPlaces.map((p) => p.city))).sort(),
    [state.savedPlaces]
  );

  const filteredPlaces = useMemo(() => {
    const list = state.savedPlaces.filter((p) => {
      if (cityFilter !== 'all' && p.city !== cityFilter) return false;
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (collectionFilter !== 'all' && !p.collectionIds.includes(collectionFilter)) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          p.city.toLowerCase().includes(q) ||
          (p.neighbourhood || '').toLowerCase().includes(q) ||
          p.notes.toLowerCase().includes(q) ||
          p.tags.some((t) => t.toLowerCase().includes(q))
        );
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'price_asc') {
        const pa = a.price ?? Number.MAX_SAFE_INTEGER;
        const pb = b.price ?? Number.MAX_SAFE_INTEGER;
        return pa - pb;
      }
      if (sortBy === 'rating_desc') {
        return (b.personalRating || 0) - (a.personalRating || 0);
      }
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [state.savedPlaces, cityFilter, categoryFilter, statusFilter, collectionFilter, search, sortBy]);

  // Places for side-by-side comparison
  const comparablePlaces = useMemo(() => {
    return state.savedPlaces.filter((p) => {
      if (cityFilter !== 'all' && p.city !== cityFilter) return false;
      if (compareType === 'accommodation') return ['apartment', 'hotel', 'hostel', 'coliving'].includes(p.category);
      if (compareType === 'coworking') return p.category === 'coworking';
      if (compareType === 'gym') return p.category === 'gym';
      if (compareType === 'cafe') return p.category === 'cafe';
      return !['apartment', 'hotel', 'hostel', 'coliving', 'coworking', 'gym', 'cafe'].includes(p.category);
    });
  }, [state.savedPlaces, cityFilter, compareType]);

  const referencePlace = state.savedPlaces.find((p) => p.id === referencePlaceId);

  const comparisonHighlights = useMemo(() => {
    let cheapestId = '';
    let cheapestCost = Number.MAX_SAFE_INTEGER;
    let closestId = '';
    let closestDist = Number.MAX_SAFE_INTEGER;
    let bestMatchId = '';
    let bestRating = -1;

    for (const p of comparablePlaces) {
      const monthly = normalizePriceToMonthly(p.price, p.pricingFrequency, 30);
      if (monthly !== undefined) {
        const inPref = convertCurrency(
          monthly,
          p.priceCurrency,
          state.preferences.preferredCurrency,
          state.exchangeRates
        );
        if (inPref < cheapestCost) {
          cheapestCost = inPref;
          cheapestId = p.id;
        }
      }
      if (
        canPlotPlaceOnOpenStreetMap(referencePlace) &&
        canPlotPlaceOnOpenStreetMap(p) &&
        referencePlace &&
        p.id !== referencePlace.id
      ) {
        const d = haversineDistanceKm(referencePlace.lat!, referencePlace.lng!, p.lat!, p.lng!);
        if (d < closestDist) {
          closestDist = d;
          closestId = p.id;
        }
      }
      const score = (p.personalRating || 0) * 10 + (p.status === 'shortlisted' || p.status === 'favourite' ? 5 : 0);
      if (score > bestRating && p.personalRating) {
        bestRating = score;
        bestMatchId = p.id;
      }
    }

    return { cheapestId, closestId, bestMatchId };
  }, [comparablePlaces, referencePlace, state.preferences.preferredCurrency, state.exchangeRates]);

  const handleCreateCollection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCollectionName.trim()) return;
    const now = new Date().toISOString();
    upsertCollection({
      id: `col-${Date.now()}`,
      name: newCollectionName.trim(),
      createdAt: now,
      updatedAt: now,
    });
    setNewCollectionName('');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Saved Places &amp; Maps
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Organise apartments, coworking spaces, gyms, and daily spots across collections without duplicating records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenQuickSave}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-700"
          >
            <Link2 className="h-3.5 w-3.5" />
            Quick Save Link
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingPlace(null);
              setEditorOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Place Manually
          </button>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
          {[
            { id: 'places', label: `Places (${state.savedPlaces.length})`, icon: List },
            { id: 'map', label: 'Interactive Map', icon: MapIcon },
            { id: 'compare', label: 'Compare Places', icon: Columns },
            { id: 'mymaps', label: 'Google Maps & Import', icon: Upload },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as typeof tab)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                  tab === t.id
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-teal-600 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <select
          aria-label="Filter saved places by city"
          value={cityFilter}
          onChange={(e) => setCityFilter(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          <option value="all">All cities</option>
          {cities.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </div>

      {/* PLACES TAB */}
      {tab === 'places' && (
        <div className="space-y-4">
          {/* Collections bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#111B2E]">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCollectionFilter('all')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                  collectionFilter === 'all'
                    ? 'bg-[#0F1E36] text-white dark:bg-teal-600'
                    : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                All collections
              </button>
              {state.collections.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCollectionFilter(c.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                    collectionFilter === c.id
                      ? 'bg-[#0F1E36] text-white dark:bg-teal-600'
                      : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {c.name}
                </button>
              ))}
            </div>
            <form onSubmit={handleCreateCollection} className="flex items-center gap-1.5">
              <input
                type="text"
                value={newCollectionName}
                onChange={(e) => setNewCollectionName(e.target.value)}
                placeholder="New collection…"
                aria-label="New collection name"
                className="w-36 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <button
                type="submit"
                aria-label="Create collection"
                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
              >
                <FolderPlus className="h-3.5 w-3.5" /> Add
              </button>
            </form>
          </div>

          {/* Search & filter row */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search saved places…"
                aria-label="Search saved places"
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as PlaceCategory | 'all')}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value="all">All 24 categories</option>
              {Object.entries(PLACE_CATEGORY_META).map(([k, m]) => (
                <option key={k} value={k}>{m.label}</option>
              ))}
            </select>
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as PlaceStatus | 'all')}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value="all">All statuses</option>
              {Object.entries(PLACE_STATUS_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{v.label}</option>
              ))}
            </select>
            <select
              aria-label="Sort saved places"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value="newest">Sort: Recently updated</option>
              <option value="price_asc">Sort: Lowest price</option>
              <option value="rating_desc">Sort: Highest personal rating</option>
            </select>
          </div>

          {filteredPlaces.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-[#111B2E]">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">No saved places match these filters.</p>
              <button
                type="button"
                onClick={onOpenQuickSave}
                className="mt-3 rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700"
              >
                Quick Save your first place
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredPlaces.map((place) => {
                const catMeta = PLACE_CATEGORY_META[place.category];
                const CatIcon = catMeta.icon;
                const statusMeta = PLACE_STATUS_LABELS[place.status];

                return (
                  <article
                    key={place.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111B2E]"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <CatIcon className={`h-4 w-4 ${catMeta.color}`} />
                          <span>{catMeta.label}</span>
                          <span>·</span>
                          <span>{place.city}</span>
                        </div>
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {isValidGooglePlaceId(place.googlePlaceId) && (
                            <SemanticLabel tone="green">Place ID</SemanticLabel>
                          )}
                          {!canPlotPlaceOnOpenStreetMap(place) && (
                            <SemanticLabel tone="grey">Unpinned</SemanticLabel>
                          )}
                          <SemanticLabel tone={statusMeta.tone}>{statusMeta.label}</SemanticLabel>
                        </div>
                      </div>

                      <h3 className="mt-2 text-sm font-bold text-slate-900 dark:text-white">
                        {place.name}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {[
                          place.neighbourhood,
                          place.country,
                          place.providerLinks.length > 0
                            ? `${place.providerLinks.length} saved link${place.providerLinks.length === 1 ? '' : 's'}`
                            : null,
                          place.isDemonstration ? 'Demo record' : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>

                      <div className="mt-3 flex items-baseline justify-between border-y border-slate-100 py-2 text-xs dark:border-slate-800">
                        <span className="font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                          {place.price !== undefined
                            ? `${formatMoney(place.price, place.priceCurrency)} / ${place.pricingFrequency}`
                            : 'Price unknown'}
                        </span>
                        <span className="text-slate-500 tabular-nums">
                          {place.personalRating ? `Rating: ${place.personalRating}/5` : 'Unrated'}
                        </span>
                      </div>

                      {/* Category-specific quick highlights */}
                      {place.accommodationDetails && (
                        <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                          {place.accommodationDetails.internetMbps ? `${place.accommodationDetails.internetMbps} Mbps · ` : ''}
                          {place.accommodationDetails.dedicatedWorkspace === true ? 'Desk · ' : ''}
                          {place.accommodationDetails.coworkingIncluded === true ? 'Coworking included · ' : ''}
                          {place.accommodationDetails.gymIncluded === true ? 'Gym included · ' : ''}
                          {place.accommodationDetails.cancellationTerms || 'Check cancellation terms'}
                        </p>
                      )}
                      {place.coworkingDetails && (
                        <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                          {place.coworkingDetails.downloadMbps ? `${place.coworkingDetails.downloadMbps} Mbps · ` : ''}
                          {place.coworkingDetails.access24Hour === true ? '24/7 access · ' : `${place.openingHours || 'Hours unverified'} · `}
                          {place.coworkingDetails.privateCallBooths === true ? 'Call booths' : 'Call booths unknown'}
                        </p>
                      )}
                      {place.gymDetails && (
                        <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                          {place.gymDetails.access24Hour === true ? '24/7 · ' : `${place.openingHours || ''} · `}
                          {place.gymDetails.freeWeights === true ? 'Free weights · ' : ''}
                          {place.gymDetails.airConditioning === true ? 'Air-conditioned' : 'Open air / AC unknown'}
                        </p>
                      )}

                      {place.notes && (
                        <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                          {place.notes}
                        </p>
                      )}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                      <div className="flex items-center gap-2">
                        {canPlotPlaceOnOpenStreetMap(place) ? (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedMapPlaceId(place.id);
                              setTab('map');
                            }}
                            className="font-medium text-teal-700 hover:underline dark:text-teal-400"
                          >
                            View on map
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPlace(place);
                              setEditorOpen(true);
                            }}
                            aria-label={`Pin location for ${place.name}`}
                            className="font-medium text-amber-700 hover:underline dark:text-amber-400"
                          >
                            Pin location
                          </button>
                        )}
                        <a
                          href={buildGoogleMapsPlaceUrl({
                            name: place.name,
                            city: place.city,
                            country: place.country,
                            lat: canPlotPlaceOnOpenStreetMap(place) ? place.lat : undefined,
                            lng: canPlotPlaceOnOpenStreetMap(place) ? place.lng : undefined,
                            googlePlaceId: place.googlePlaceId,
                          })}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open ${place.name} in Google Maps`}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-medium text-slate-700 hover:border-teal-300 hover:text-teal-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-teal-400"
                        >
                          Open in Google Maps <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPlace(place);
                            setEditorOpen(true);
                          }}
                          aria-label={`Edit ${place.name}`}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteSavedPlace(place.id)}
                          aria-label={`Delete ${place.name}`}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* INTERACTIVE MAP TAB */}
      {tab === 'map' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-4 space-y-2 max-h-[560px] overflow-y-auto pr-1">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              Select an accommodation to inspect nearby coworking, gyms, cafés, and walking times:
            </p>
            {filteredPlaces.map((p) => {
              const active = p.id === selectedMapPlaceId;
              const isPinned = canPlotPlaceOnOpenStreetMap(p);
              return (
                <div
                  key={p.id}
                  className={`flex items-start justify-between gap-2 rounded-xl border p-3 transition-colors ${
                    active
                      ? 'border-teal-600 bg-teal-50/60 dark:bg-teal-950/30'
                      : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-[#111B2E]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedMapPlaceId(p.id)}
                    className="flex-1 text-left"
                  >
                    <p className="text-xs font-bold text-slate-900 dark:text-white">{p.name}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {PLACE_CATEGORY_META[p.category].label} · {p.city}
                      {p.price !== undefined ? ` · ${formatMoney(p.price, p.priceCurrency)}/${p.pricingFrequency}` : ''}
                      {!isPinned ? ' · Unpinned' : ''}
                    </p>
                  </button>
                  {!isPinned && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPlace(p);
                        setEditorOpen(true);
                      }}
                      className="shrink-0 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-amber-700 hover:bg-amber-50 dark:border-slate-700 dark:text-amber-400"
                    >
                      Pin
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          <div className="lg:col-span-8">
            <InteractiveMap
              places={filteredPlaces}
              theme={state.theme}
              selectedPlaceId={selectedMapPlaceId}
              onSelectPlace={(p) => setSelectedMapPlaceId(p.id)}
              heightClass="h-[460px]"
            />
          </div>
        </div>
      )}

      {/* COMPARE PLACES TAB */}
      {tab === 'compare' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-[#111B2E]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['accommodation', 'Accommodation'],
                  ['coworking', 'Coworking spaces'],
                  ['gym', 'Gyms'],
                  ['cafe', 'Cafés'],
                  ['other', 'Other places'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setCompareType(id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                    compareType === id
                      ? 'bg-[#0F1E36] text-white dark:bg-teal-600'
                      : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              Measure walking distance to:
              <select
                value={referencePlaceId}
                onChange={(e) => setReferencePlaceId(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value="">None</option>
                {state.savedPlaces
                  .filter((p) => canPlotPlaceOnOpenStreetMap(p))
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({PLACE_CATEGORY_META[p.category].label})
                    </option>
                  ))}
              </select>
            </label>
          </div>

          {comparablePlaces.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              Save at least one place in this category to compare side by side.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800">
                    <th className="py-2 pr-3 text-left text-slate-500">Attribute</th>
                    {comparablePlaces.map((p) => (
                      <th key={p.id} className="px-3 py-2 text-left">
                        <span className="block font-bold text-slate-900 dark:text-white">{p.name}</span>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {comparisonHighlights.cheapestId === p.id && <SemanticLabel tone="green">Cheapest</SemanticLabel>}
                          {comparisonHighlights.closestId === p.id && <SemanticLabel tone="teal">Closest</SemanticLabel>}
                          {comparisonHighlights.bestMatchId === p.id && <SemanticLabel tone="amber">Best match</SemanticLabel>}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  <tr>
                    <td className="py-2.5 pr-3 text-slate-500">Price (original currency)</td>
                    {comparablePlaces.map((p) => (
                      <td key={p.id} className="px-3 py-2.5 font-mono font-semibold tabular-nums">
                        {p.price !== undefined
                          ? `${formatMoney(p.price, p.priceCurrency)} / ${p.pricingFrequency}`
                          : 'Unknown'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-3 text-slate-500">Location</td>
                    {comparablePlaces.map((p) => (
                      <td key={p.id} className="px-3 py-2.5">
                        {p.neighbourhood ? `${p.neighbourhood}, ${p.city}` : p.city}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-3 text-slate-500">
                      Walking time to {referencePlace ? referencePlace.name : 'selected spot'}
                    </td>
                    {comparablePlaces.map((p) => {
                      if (!canPlotPlaceOnOpenStreetMap(referencePlace) || !canPlotPlaceOnOpenStreetMap(p) || !referencePlace) {
                        return (
                          <td key={p.id} className="px-3 py-2.5 text-slate-400">
                            {!canPlotPlaceOnOpenStreetMap(p) ? 'Unknown — pin location' : 'Unknown'}
                          </td>
                        );
                      }
                      const t = estimateTravelTimes(
                        haversineDistanceKm(referencePlace.lat!, referencePlace.lng!, p.lat!, p.lng!)
                      );
                      return (
                        <td key={p.id} className="px-3 py-2.5 font-mono tabular-nums">
                          {t.walkingMinutes} min ({t.distanceKm} km)
                        </td>
                      );
                    })}
                  </tr>
                  {compareType === 'accommodation' && (
                    <>
                      <tr>
                        <td className="py-2.5 pr-3 text-slate-500">Internet speed</td>
                        {comparablePlaces.map((p) => (
                          <td key={p.id} className="px-3 py-2.5 font-mono tabular-nums">
                            {p.accommodationDetails?.internetMbps ? `${p.accommodationDetails.internetMbps} Mbps` : 'Unknown'}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-3 text-slate-500">Dedicated workspace</td>
                        {comparablePlaces.map((p) => (
                          <td key={p.id} className="px-3 py-2.5">
                            {p.accommodationDetails?.dedicatedWorkspace === true
                              ? 'Yes'
                              : p.accommodationDetails?.dedicatedWorkspace === false
                                ? 'No'
                                : 'Unknown'}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-3 text-slate-500">Coworking / Gym included</td>
                        {comparablePlaces.map((p) => (
                          <td key={p.id} className="px-3 py-2.5">
                            CW: {p.accommodationDetails?.coworkingIncluded === true ? 'Included' : p.accommodationDetails?.coworkingIncluded === false ? 'No' : 'Unknown'} · Gym:{' '}
                            {p.accommodationDetails?.gymIncluded === true ? 'Included' : p.accommodationDetails?.gymIncluded === false ? 'No' : 'Unknown'}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-3 text-slate-500">Cancellation terms</td>
                        {comparablePlaces.map((p) => (
                          <td key={p.id} className="px-3 py-2.5">
                            {p.accommodationDetails?.cancellationTerms || 'Unknown'}
                          </td>
                        ))}
                      </tr>
                    </>
                  )}
                  {compareType === 'coworking' && (
                    <>
                      <tr>
                        <td className="py-2.5 pr-3 text-slate-500">Download speed</td>
                        {comparablePlaces.map((p) => (
                          <td key={p.id} className="px-3 py-2.5 font-mono">
                            {p.coworkingDetails?.downloadMbps ? `${p.coworkingDetails.downloadMbps} Mbps` : 'Unknown'}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-3 text-slate-500">24-hour access</td>
                        {comparablePlaces.map((p) => (
                          <td key={p.id} className="px-3 py-2.5">
                            {p.coworkingDetails?.access24Hour === true ? 'Yes (24/7)' : p.openingHours || 'Unknown'}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-3 text-slate-500">Private call booths / Backup power</td>
                        {comparablePlaces.map((p) => (
                          <td key={p.id} className="px-3 py-2.5">
                            Booths: {p.coworkingDetails?.privateCallBooths === true ? 'Yes' : 'Unknown'} · Backup:{' '}
                            {p.coworkingDetails?.backupElectricity === true ? 'Yes' : 'Unknown'}
                          </td>
                        ))}
                      </tr>
                    </>
                  )}
                  {compareType === 'gym' && (
                    <>
                      <tr>
                        <td className="py-2.5 pr-3 text-slate-500">Opening hours</td>
                        {comparablePlaces.map((p) => (
                          <td key={p.id} className="px-3 py-2.5">{p.openingHours || 'Unknown'}</td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-3 text-slate-500">Free weights / Air conditioning</td>
                        {comparablePlaces.map((p) => (
                          <td key={p.id} className="px-3 py-2.5">
                            Weights: {p.gymDetails?.freeWeights === true ? 'Yes' : 'Unknown'} · AC:{' '}
                            {p.gymDetails?.airConditioning === true ? 'Yes' : p.gymDetails?.airConditioning === false ? 'No' : 'Unknown'}
                          </td>
                        ))}
                      </tr>
                    </>
                  )}
                  <tr>
                    <td className="py-2.5 pr-3 text-slate-500">Status &amp; rating</td>
                    {comparablePlaces.map((p) => (
                      <td key={p.id} className="px-3 py-2.5">
                        {PLACE_STATUS_LABELS[p.status].label} · {p.personalRating ? `${p.personalRating}/5` : 'Unknown'}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* GOOGLE MAPS, TAKEOUT, SHORTLIST & MY MAPS TAB */}
      {tab === 'mymaps' && (
        <GoogleMapsHubPanel
          filteredPlaces={filteredPlaces}
          onOpenQuickSave={onOpenQuickSave}
        />
      )}

      <PlaceEditorModal
        key={editingPlace?.id || 'new-place'}
        open={editorOpen}
        initialPlace={editingPlace}
        onClose={() => setEditorOpen(false)}
      />
    </div>
  );
};
