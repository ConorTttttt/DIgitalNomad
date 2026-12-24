import React, { useCallback, useMemo, useState } from 'react';
import {
  Bookmark,
  CloudSun,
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
  Users,
} from 'lucide-react';
import { useNomad } from '../../context/NomadContext';
import type { PlaceCategory, PlaceStatus, SavedPlace } from '../../types/nomad';
import {
  DestinationVisual,
  PLACE_CATEGORY_META,
  PLACE_STATUS_LABELS,
  SemanticLabel,
} from '../shared/StatusText';
import { InteractiveMap } from '../shared/InteractiveMap';
import { WeatherComparePanel } from '../shared/WeatherComparePanel';
import { weatherAriaSuffix, WeatherPill } from '../shared/WeatherDisplay';
import { useTemperatureUnit, useWeather } from '../../hooks/useWeather';
import { PlaceEditorModal } from '../modals/PlaceEditorModal';
import { ContactsPanel } from './ContactsPanel';
import { GoogleMapsHubPanel } from './GoogleMapsHubPanel';
import {
  convertCurrency,
  formatMoney,
} from '../../utils/budgetEngine';
import { calculateStayCost, comparableMonthlyPrice } from '../../utils/stayPlanning';
import { evaluateDestinationMatch } from '../../utils/destinationScoring';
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
    allDestinations,
    toggleSaveDestination,
    deleteSavedPlace,
    upsertCollection,
  } = useNomad();

  const [tab, setTab] = useState<'places' | 'map' | 'compare' | 'mymaps' | 'contacts'>('places');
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

  const [compareType, setCompareType] = useState<'accommodation' | 'coworking' | 'gym' | 'cafe' | 'other'>('accommodation');
  const [referencePlaceId, setReferencePlaceId] = useState<string>(
    state.savedPlaces.find((p) => p.category === 'gym')?.id || ''
  );

  const savedDestinationCards = useMemo(() => {
    const currentMonth = new Date().getMonth() + 1;
    return allDestinations
      .filter((d) => state.savedDestinationIds.includes(d.id))
      .map((dest) => ({
        dest,
        match: evaluateDestinationMatch(dest, state.preferences, state.exchangeRates, currentMonth),
      }));
  }, [allDestinations, state.savedDestinationIds, state.preferences, state.exchangeRates]);

  const [weatherOpen, setWeatherOpen] = useState(false);
  const temperatureUnit = useTemperatureUnit();
  const liveWeather = useWeather(
    savedDestinationCards.map(({ dest }) => dest),
    tab === 'places'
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
        const monthly = (p: SavedPlace) =>
          comparableMonthlyPrice(p, state.preferences.preferredCurrency, state.exchangeRates) ?? Number.MAX_VALUE;
        return monthly(a) - monthly(b);
      }
      if (sortBy === 'rating_desc') {
        return (b.personalRating || 0) - (a.personalRating || 0);
      }
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [state.savedPlaces, cityFilter, categoryFilter, statusFilter, collectionFilter, search, sortBy, state.preferences.preferredCurrency, state.exchangeRates]);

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

  const [nights, setNights] = useState(30);
  const currency = state.preferences.preferredCurrency;
  /** Total and deposit in the planner's currency. */
  const stayCost = useCallback(
    (p: SavedPlace, forNights: number) => {
      const cost = calculateStayCost(p, forNights);
      const convert = (n: number) => convertCurrency(n, p.priceCurrency, currency, state.exchangeRates);
      return cost && { total: convert(cost.total), fees: convert(cost.fees), deposit: convert(cost.deposit) };
    },
    [currency, state.exchangeRates]
  );

  const comparisonHighlights = useMemo(() => {
    let cheapestId = '';
    let cheapestCost = Number.MAX_SAFE_INTEGER;
    let closestId = '';
    let closestDist = Number.MAX_SAFE_INTEGER;
    let bestMatchId = '';
    let bestRating = -1;

    for (const p of comparablePlaces) {
      const cost = compareType === 'accommodation' ? stayCost(p, nights)?.total : comparableMonthlyPrice(p, currency, state.exchangeRates);
      if (cost !== undefined && cost < cheapestCost) {
        cheapestCost = cost;
        cheapestId = p.id;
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
  }, [comparablePlaces, referencePlace, compareType, nights, currency, stayCost, state.exchangeRates]);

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
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#1C1917] dark:text-[#F5F2EB]">
            Saved Places &amp; Maps
          </h1>
          <p className="mt-0.5 text-xs text-[#57534E] dark:text-[#A8A29E]">
            Organise apartments, coworking spaces, gyms, and daily spots across collections without duplicating records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenQuickSave}
            className="we-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
          >
            <Link2 className="h-3.5 w-3.5" strokeWidth={1.5} />
            Quick Save Link
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingPlace(null);
              setEditorOpen(true);
            }}
            className="we-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
            Add Place Manually
          </button>
          <button
            type="button"
            onClick={() => setWeatherOpen(true)}
            className="we-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold"
          >
            <CloudSun className="h-3.5 w-3.5" strokeWidth={1.5} />
            Compare Weather
          </button>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-[12px] bg-[#EFECE6] p-1 dark:bg-[#2A2723]">
          {[
            { id: 'places', label: `Places (${state.savedPlaces.length})`, icon: List },
            { id: 'map', label: 'Interactive Map', icon: MapIcon },
            { id: 'compare', label: 'Compare Places', icon: Columns },
            { id: 'mymaps', label: 'Google Maps & Import', icon: Upload },
            { id: 'contacts', label: `Contacts (${state.contacts.length})`, icon: Users },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as typeof tab)}
                className={`inline-flex items-center gap-1.5 rounded-[10px] px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors duration-150 ease-out ${
                  active
                    ? 'bg-[#2F5D50]/14 text-[#2F5D50] border border-[#2F5D50]/25 font-semibold dark:bg-[#52947E]/18 dark:text-[#52947E] dark:border-[#52947E]/35'
                    : 'border border-transparent text-[#57534E] hover:text-[#1C1917] dark:text-[#A8A29E] dark:hover:text-[#F5F2EB]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" strokeWidth={1.5} />
                {t.label}
              </button>
            );
          })}
        </div>

        {tab !== 'contacts' && <select
          aria-label="Filter saved places by city"
          value={cityFilter}
          onChange={(e) => setCityFilter(e.target.value)}
          className="we-input px-3 py-1.5 text-xs"
        >
          <option value="all">All cities</option>
          {cities.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>}
      </div>

      {tab === 'contacts' && <ContactsPanel />}

      {/* PLACES TAB */}
      {tab === 'places' && (
        <div className="space-y-5">
          {/* Saved Destinations — Immersive Overlay Cards */}
          {savedDestinationCards.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-bold text-[#1C1917] dark:text-[#F5F2EB]">
                  Saved Destinations ({savedDestinationCards.length})
                </h2>
                {cityFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setCityFilter('all')}
                    className="text-xs font-medium text-[#2F5D50] hover:underline dark:text-[#52947E]"
                  >
                    Show all cities
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {savedDestinationCards.map(({ dest, match }) => {
                  const isFilteredCity = cityFilter === dest.city;
                  const countInCity = state.savedPlaces.filter(
                    (p) => p.city.toLowerCase() === dest.city.toLowerCase()
                  ).length;
                  return (
                    <div
                      key={dest.id}
                      className={`we-card group relative overflow-hidden ${
                        isFilteredCity ? 'ring-2 ring-[#2F5D50] dark:ring-[#52947E]' : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setCityFilter(isFilteredCity ? 'all' : dest.city)}
                        className="block w-full text-left"
                        aria-label={`Filter saved places by ${dest.city}${weatherAriaSuffix(liveWeather.data[dest.id], temperatureUnit, liveWeather.now)}`}
                      >
                        <DestinationVisual
                          destination={dest}
                          className="h-40"
                          matchScore={match.score}
                          cappedByRisk={match.cappedByRisk}
                          tags={[
                            `${countInCity} saved place${countInCity === 1 ? '' : 's'}`,
                            match.estimatedMonthlyPreferred !== undefined
                              ? `~${formatMoney(match.estimatedMonthlyPreferred, state.preferences.preferredCurrency)}/mo`
                              : 'Budget unknown',
                          ]}
                          topLeftBadge={
                            <>
                              <span
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleSaveDestination(dest.id);
                                }}
                                role="button"
                                tabIndex={0}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    toggleSaveDestination(dest.id);
                                  }
                                }}
                                className="inline-flex items-center gap-1 rounded-full border border-[#52947E]/50 bg-[#2F5D50]/85 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-md hover:bg-[#2F5D50]"
                              >
                                <Bookmark className="h-3 w-3" strokeWidth={1.5} />
                                Saved
                              </span>
                              <WeatherPill
                                entry={liveWeather.data[dest.id]}
                                unit={temperatureUnit}
                                now={liveWeather.now}
                                failed={liveWeather.failed}
                              />
                            </>
                          }
                        />
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Collections bar */}
          <div className="we-card flex flex-wrap items-center justify-between gap-2.5 p-3.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCollectionFilter('all')}
                className={`px-3 py-1 text-xs font-medium ${
                  collectionFilter === 'all' ? 'we-chip-sage font-semibold' : 'we-chip-neutral'
                }`}
              >
                All collections
              </button>
              {state.collections.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCollectionFilter(c.id)}
                  className={`px-3 py-1 text-xs font-medium ${
                    collectionFilter === c.id ? 'we-chip-sage font-semibold' : 'we-chip-neutral'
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
                className="we-input w-36 px-2.5 py-1.5 text-xs"
              />
              <button
                type="submit"
                aria-label="Create collection"
                className="we-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium"
              >
                <FolderPlus className="h-3.5 w-3.5 text-[#2F5D50] dark:text-[#52947E]" strokeWidth={1.5} /> Add
              </button>
            </form>
          </div>

          {/* Search & filter row */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#57534E] dark:text-[#A8A29E]" strokeWidth={1.5} />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search saved places…"
                aria-label="Search saved places"
                className="we-input w-full py-2 pl-9 pr-3 text-sm"
              />
            </div>
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as PlaceCategory | 'all')}
              className="we-input px-3 py-2 text-sm"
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
              className="we-input px-3 py-2 text-sm"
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
              className="we-input px-3 py-2 text-sm"
            >
              <option value="newest">Sort: Recently updated</option>
              <option value="price_asc">Sort: Lowest monthly cost</option>
              <option value="rating_desc">Sort: Highest personal rating</option>
            </select>
          </div>

          {filteredPlaces.length === 0 ? (
            <div className="we-card p-8 text-center">
              <p className="text-sm font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
                No saved places match these filters.
              </p>
              <button
                type="button"
                onClick={onOpenQuickSave}
                className="we-btn-primary mt-3 px-4 py-2 text-xs"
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
                  <article key={place.id} className="we-card flex flex-col justify-between p-4">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs text-[#57534E] dark:text-[#A8A29E]">
                          <CatIcon className={`h-4 w-4 ${catMeta.color}`} strokeWidth={1.5} />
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

                      <h3 className="mt-2 font-display text-sm font-bold text-[#1C1917] dark:text-[#F5F2EB]">
                        {place.name}
                      </h3>
                      <p className="mt-0.5 text-xs text-[#57534E] dark:text-[#A8A29E]">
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

                      <div className="mt-3 flex items-baseline justify-between border-y border-[#E2DDD5] py-2 text-xs dark:border-[#332F2A]">
                        <span className="font-mono text-sm font-bold text-[#1C1917] dark:text-[#F5F2EB] tabular-nums">
                          {place.price !== undefined
                            ? `${formatMoney(place.price, place.priceCurrency)} / ${place.pricingFrequency}`
                            : 'Price unknown'}
                        </span>
                        <span className="font-mono text-[#57534E] dark:text-[#A8A29E] tabular-nums">
                          {place.personalRating ? `Rating: ${place.personalRating}/5` : 'Unrated'}
                        </span>
                      </div>

                      {place.accommodationDetails && (
                        <p className="mt-2 text-xs text-[#57534E] dark:text-[#A8A29E]">
                          {place.accommodationDetails.internetMbps ? `${place.accommodationDetails.internetMbps} Mbps · ` : ''}
                          {place.accommodationDetails.dedicatedWorkspace === true ? 'Desk · ' : ''}
                          {place.accommodationDetails.coworkingIncluded === true ? 'Coworking included · ' : ''}
                          {place.accommodationDetails.gymIncluded === true ? 'Gym included · ' : ''}
                          {place.accommodationDetails.cancellationTerms || 'Check cancellation terms'}
                        </p>
                      )}
                      {place.coworkingDetails && (
                        <p className="mt-2 text-xs text-[#57534E] dark:text-[#A8A29E]">
                          {place.coworkingDetails.downloadMbps ? `${place.coworkingDetails.downloadMbps} Mbps · ` : ''}
                          {place.coworkingDetails.access24Hour === true ? '24/7 access · ' : `${place.openingHours || 'Hours unverified'} · `}
                          {place.coworkingDetails.privateCallBooths === true ? 'Call booths' : 'Call booths unknown'}
                        </p>
                      )}
                      {place.gymDetails && (
                        <p className="mt-2 text-xs text-[#57534E] dark:text-[#A8A29E]">
                          {place.gymDetails.access24Hour === true ? '24/7 · ' : `${place.openingHours || ''} · `}
                          {place.gymDetails.freeWeights === true ? 'Free weights · ' : ''}
                          {place.gymDetails.airConditioning === true ? 'Air-conditioned' : 'Open air / AC unknown'}
                        </p>
                      )}

                      {place.notes && (
                        <p className="mt-2 text-xs text-[#57534E] dark:text-[#A8A29E] line-clamp-2">
                          {place.notes}
                        </p>
                      )}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2DDD5] pt-3 text-xs dark:border-[#332F2A]">
                      <div className="flex items-center gap-2">
                        {canPlotPlaceOnOpenStreetMap(place) ? (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedMapPlaceId(place.id);
                              setTab('map');
                            }}
                            className="font-medium text-[#2F5D50] hover:underline dark:text-[#52947E]"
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
                            className="font-medium text-[#B45309] hover:underline dark:text-[#F59E0B]"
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
                          className="we-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-[11px]"
                        >
                          Open in Google Maps <ExternalLink className="h-3 w-3" strokeWidth={1.5} />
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
                          className="rounded-[10px] p-1.5 text-[#57534E] hover:bg-[#EFECE6] hover:text-[#1C1917] dark:text-[#A8A29E] dark:hover:bg-[#2A2723] dark:hover:text-[#F5F2EB] transition-colors duration-150 ease-out"
                        >
                          <Edit3 className="h-3.5 w-3.5" strokeWidth={1.5} />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteSavedPlace(place.id)}
                          aria-label={`Delete ${place.name}`}
                          className="rounded-[10px] p-1.5 text-[#57534E] hover:bg-[#B91C1C]/10 hover:text-[#B91C1C] dark:text-[#A8A29E] dark:hover:bg-[#EF4444]/15 dark:hover:text-[#EF4444] transition-colors duration-150 ease-out"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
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
            <p className="text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
              Select an accommodation to inspect nearby coworking, gyms, cafés, and walking times:
            </p>
            {filteredPlaces.map((p) => {
              const active = p.id === selectedMapPlaceId;
              const isPinned = canPlotPlaceOnOpenStreetMap(p);
              return (
                <div
                  key={p.id}
                  className={`flex items-start justify-between gap-2 rounded-[12px] border p-3 transition-colors duration-150 ease-out ${
                    active
                      ? 'border-[#2F5D50]/45 bg-[#2F5D50]/10 dark:border-[#52947E]/50 dark:bg-[#52947E]/15'
                      : 'border-[#E2DDD5] bg-[#FFFFFF] hover:border-[#2F5D50]/30 dark:border-[#332F2A] dark:bg-[#201E1B]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedMapPlaceId(p.id)}
                    className="flex-1 text-left"
                  >
                    <p className="text-xs font-bold text-[#1C1917] dark:text-[#F5F2EB]">{p.name}</p>
                    <p className="mt-0.5 text-[11px] text-[#57534E] dark:text-[#A8A29E]">
                      {PLACE_CATEGORY_META[p.category].label} · {p.city}
                      {p.price !== undefined ? (
                        <span className="font-mono"> · {formatMoney(p.price, p.priceCurrency)}/{p.pricingFrequency}</span>
                      ) : (
                        ''
                      )}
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
                      className="shrink-0 rounded-[10px] border border-[#B45309]/30 bg-[#B45309]/10 px-2 py-1 text-[11px] font-medium text-[#B45309] dark:border-[#F59E0B]/35 dark:bg-[#F59E0B]/15 dark:text-[#F59E0B]"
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
        <div className="we-card p-5 space-y-4">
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
                  className={`px-3 py-1.5 text-xs font-medium ${
                    compareType === id ? 'we-chip-sage font-semibold' : 'we-chip-neutral'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <label className="flex items-center gap-2 text-xs text-[#57534E] dark:text-[#A8A29E]">
              Measure walking distance to:
              <select
                value={referencePlaceId}
                onChange={(e) => setReferencePlaceId(e.target.value)}
                className="we-input px-2.5 py-1.5 text-xs"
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
            <p className="py-8 text-center text-sm text-[#57534E] dark:text-[#A8A29E]">
              Save at least one place in this category to compare side by side.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-xs">
                <thead>
                  <tr className="border-b border-[#E2DDD5] dark:border-[#332F2A]">
                    <th className="py-2 pr-3 text-left text-[#57534E] dark:text-[#A8A29E]">Attribute</th>
                    {comparablePlaces.map((p) => (
                      <th key={p.id} className="px-3 py-2 text-left">
                        <span className="block font-bold text-[#1C1917] dark:text-[#F5F2EB]">{p.name}</span>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {comparisonHighlights.cheapestId === p.id && <SemanticLabel tone="green">Cheapest</SemanticLabel>}
                          {comparisonHighlights.closestId === p.id && <SemanticLabel tone="teal">Closest</SemanticLabel>}
                          {comparisonHighlights.bestMatchId === p.id && <SemanticLabel tone="amber">Best match</SemanticLabel>}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2DDD5]/70 dark:divide-[#332F2A]">
                  <tr>
                    <td className="py-2.5 pr-3 text-[#57534E] dark:text-[#A8A29E]">Price (original currency)</td>
                    {comparablePlaces.map((p) => (
                      <td key={p.id} className="px-3 py-2.5 font-mono font-semibold tabular-nums text-[#1C1917] dark:text-[#F5F2EB]">
                        {p.price !== undefined
                          ? `${formatMoney(p.price, p.priceCurrency)} / ${p.pricingFrequency}`
                          : 'Unknown'}
                      </td>
                    ))}
                  </tr>
                  {compareType === 'accommodation' && (
                    <tr>
                      <td className="py-2.5 pr-3 text-[#57534E] dark:text-[#A8A29E]">
                        <label>
                          Estimated total for{' '}
                          <input
                            type="number"
                            min={1}
                            max={365}
                            value={nights}
                            onChange={(e) => setNights(Math.min(365, Math.max(1, Math.round(Number(e.target.value)) || 1)))}
                            className="we-input w-16 px-1.5 py-1 font-mono tabular-nums"
                          />{' '}
                          nights
                        </label>
                      </td>
                      {comparablePlaces.map((p) => {
                        const cost = stayCost(p, nights);
                        return (
                          <td key={p.id} className="px-3 py-2.5 text-[#57534E] dark:text-[#A8A29E]">
                            <span className="font-mono font-semibold tabular-nums text-[#1C1917] dark:text-[#F5F2EB]">
                              {cost ? `~${formatMoney(cost.total, currency)}` : 'Unknown'}
                            </span>
                            {cost && (
                              <span className="block text-[11px]">
                                {cost.fees > 0 ? `includes ${formatMoney(cost.fees, currency)} fees` : 'no fees recorded'}
                                {cost.deposit > 0 && `, plus ${formatMoney(cost.deposit, currency)} deposit`}
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  )}
                  <tr>
                    <td className="py-2.5 pr-3 text-[#57534E] dark:text-[#A8A29E]">Location</td>
                    {comparablePlaces.map((p) => (
                      <td key={p.id} className="px-3 py-2.5 text-[#1C1917] dark:text-[#F5F2EB]">
                        {p.neighbourhood ? `${p.neighbourhood}, ${p.city}` : p.city}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-3 text-[#57534E] dark:text-[#A8A29E]">
                      Walking time to {referencePlace ? referencePlace.name : 'selected spot'}
                    </td>
                    {comparablePlaces.map((p) => {
                      if (!canPlotPlaceOnOpenStreetMap(referencePlace) || !canPlotPlaceOnOpenStreetMap(p) || !referencePlace) {
                        return (
                          <td key={p.id} className="px-3 py-2.5 text-[#57534E] dark:text-[#A8A29E]">
                            {!canPlotPlaceOnOpenStreetMap(p) ? 'Unknown — pin location' : 'Unknown'}
                          </td>
                        );
                      }
                      const t = estimateTravelTimes(
                        haversineDistanceKm(referencePlace.lat!, referencePlace.lng!, p.lat!, p.lng!)
                      );
                      return (
                        <td key={p.id} className="px-3 py-2.5 font-mono tabular-nums text-[#1C1917] dark:text-[#F5F2EB]">
                          {t.walkingMinutes} min ({t.distanceKm} km)
                        </td>
                      );
                    })}
                  </tr>
                  {compareType === 'accommodation' && (
                    <>
                      <tr>
                        <td className="py-2.5 pr-3 text-[#57534E] dark:text-[#A8A29E]">Internet speed</td>
                        {comparablePlaces.map((p) => (
                          <td key={p.id} className="px-3 py-2.5 font-mono tabular-nums text-[#1C1917] dark:text-[#F5F2EB]">
                            {p.accommodationDetails?.internetMbps ? `${p.accommodationDetails.internetMbps} Mbps` : 'Unknown'}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-3 text-[#57534E] dark:text-[#A8A29E]">Dedicated workspace</td>
                        {comparablePlaces.map((p) => (
                          <td key={p.id} className="px-3 py-2.5 text-[#1C1917] dark:text-[#F5F2EB]">
                            {p.accommodationDetails?.dedicatedWorkspace === true
                              ? 'Yes'
                              : p.accommodationDetails?.dedicatedWorkspace === false
                                ? 'No'
                                : 'Unknown'}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-3 text-[#57534E] dark:text-[#A8A29E]">Coworking / Gym included</td>
                        {comparablePlaces.map((p) => (
                          <td key={p.id} className="px-3 py-2.5 text-[#1C1917] dark:text-[#F5F2EB]">
                            CW: {p.accommodationDetails?.coworkingIncluded === true ? 'Included' : p.accommodationDetails?.coworkingIncluded === false ? 'No' : 'Unknown'} · Gym:{' '}
                            {p.accommodationDetails?.gymIncluded === true ? 'Included' : p.accommodationDetails?.gymIncluded === false ? 'No' : 'Unknown'}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-3 text-[#57534E] dark:text-[#A8A29E]">Cancellation terms</td>
                        {comparablePlaces.map((p) => (
                          <td key={p.id} className="px-3 py-2.5 text-[#1C1917] dark:text-[#F5F2EB]">
                            {p.accommodationDetails?.cancellationTerms || 'Unknown'}
                          </td>
                        ))}
                      </tr>
                    </>
                  )}
                  {compareType === 'coworking' && (
                    <>
                      <tr>
                        <td className="py-2.5 pr-3 text-[#57534E] dark:text-[#A8A29E]">Download speed</td>
                        {comparablePlaces.map((p) => (
                          <td key={p.id} className="px-3 py-2.5 font-mono text-[#1C1917] dark:text-[#F5F2EB]">
                            {p.coworkingDetails?.downloadMbps ? `${p.coworkingDetails.downloadMbps} Mbps` : 'Unknown'}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-3 text-[#57534E] dark:text-[#A8A29E]">24-hour access</td>
                        {comparablePlaces.map((p) => (
                          <td key={p.id} className="px-3 py-2.5 text-[#1C1917] dark:text-[#F5F2EB]">
                            {p.coworkingDetails?.access24Hour === true ? 'Yes (24/7)' : p.openingHours || 'Unknown'}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-3 text-[#57534E] dark:text-[#A8A29E]">Private call booths / Backup power</td>
                        {comparablePlaces.map((p) => (
                          <td key={p.id} className="px-3 py-2.5 text-[#1C1917] dark:text-[#F5F2EB]">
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
                        <td className="py-2.5 pr-3 text-[#57534E] dark:text-[#A8A29E]">Opening hours</td>
                        {comparablePlaces.map((p) => (
                          <td key={p.id} className="px-3 py-2.5 text-[#1C1917] dark:text-[#F5F2EB]">{p.openingHours || 'Unknown'}</td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-3 text-[#57534E] dark:text-[#A8A29E]">Free weights / Air conditioning</td>
                        {comparablePlaces.map((p) => (
                          <td key={p.id} className="px-3 py-2.5 text-[#1C1917] dark:text-[#F5F2EB]">
                            Weights: {p.gymDetails?.freeWeights === true ? 'Yes' : 'Unknown'} · AC:{' '}
                            {p.gymDetails?.airConditioning === true ? 'Yes' : p.gymDetails?.airConditioning === false ? 'No' : 'Unknown'}
                          </td>
                        ))}
                      </tr>
                    </>
                  )}
                  <tr>
                    <td className="py-2.5 pr-3 text-[#57534E] dark:text-[#A8A29E]">Status &amp; rating</td>
                    {comparablePlaces.map((p) => (
                      <td key={p.id} className="px-3 py-2.5 font-mono text-[#1C1917] dark:text-[#F5F2EB]">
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

      {weatherOpen && <WeatherComparePanel onClose={() => setWeatherOpen(false)} />}
    </div>
  );
};
