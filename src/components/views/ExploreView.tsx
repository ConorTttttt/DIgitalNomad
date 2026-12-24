import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  Calendar,
  Columns,
  Map as MapIcon,
  List,
  Search,
  Upload,
  Check,
  Globe2,
  Inbox,
  AlertTriangle,
} from 'lucide-react';
import { useNomad } from '../../context/NomadContext';
import type { Continent, Destination, SavedPlace } from '../../types/nomad';
import { evaluateDestinationMatch } from '../../utils/destinationScoring';
import { formatMoney } from '../../utils/budgetEngine';
import { parseDestinationResearchImport } from '../../services/storageAdapter';
import { CountriesPanel } from './CountriesPanel';
import { ResearchInbox } from './ResearchPanel';
import { InteractiveMap } from '../shared/InteractiveMap';
import {
  climateTone,
  DestinationVisual,
  ratingTone,
  remoteWorkPermissionMeta,
  safetyTone,
  SemanticLabel,
} from '../shared/StatusText';

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

interface ExploreViewProps {
  onOpenDestination: (destinationId: string) => void;
  countryId: string | null;
  onSelectCountry: (countryId: string | null) => void;
  onSavePlace: (city: string, country: string) => void;
}

export const ExploreView: React.FC<ExploreViewProps> = ({
  onOpenDestination,
  countryId,
  onSelectCountry,
  onSavePlace,
}) => {
  const { state, allDestinations, toggleSaveDestination, importCustomDestinations } = useNomad();
  const [subTab, setSubTab] = useState<'countries' | 'inbox' | 'discover' | 'calendar' | 'compare' | 'import'>('countries');
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');

  // Filter controls
  const [search, setSearch] = useState('');
  const [continent, setContinent] = useState<Continent | 'all'>('all');
  const [country, setCountry] = useState<string>('all');
  const [travelMonth, setTravelMonth] = useState<number>(3); // March default for easy testing
  const [maxBudget, setMaxBudget] = useState<number>(0); // 0 = no cap
  const [workCompatibleOnly, setWorkCompatibleOnly] = useState(false);
  const [internetFilter, setInternetFilter] = useState<'all' | 'good_plus'>('all');
  const [coworkingFilter, setCoworkingFilter] = useState<'all' | 'good_plus'>('all');
  const [safetyFilter, setSafetyFilter] = useState<'all' | 'high_only'>('all');
  const [weatherFilter, setWeatherFilter] = useState<'all' | 'recommended'>('all');
  const [dnVisaOnly, setDnVisaOnly] = useState(false);
  const [beachesOnly, setBeachesOnly] = useState(false);
  const [mountainsOnly, setMountainsOnly] = useState(false);
  const [transitOnly, setTransitOnly] = useState(false);
  const [nomadHubOnly, setNomadHubOnly] = useState(false);
  const [hideExploratory, setHideExploratory] = useState(true);

  // Comparison selection
  const [compareIds, setCompareIds] = useState<string[]>(['chiang-mai', 'da-nang', 'medellin']);

  // Research import
  const [importText, setImportText] = useState('');
  const [importFormat, setImportFormat] = useState<'csv' | 'json'>('csv');
  const [importStatus, setImportStatus] = useState('');

  const unsortedCount = state.researchItems.filter((r) => !r.country).length;

  const countries = useMemo(() => {
    const set = new Set(
      allDestinations
        .filter((d) => continent === 'all' || d.continent === continent)
        .map((d) => d.country)
    );
    return Array.from(set).sort();
  }, [allDestinations, continent]);

  const evaluated = useMemo(() => {
    return allDestinations.map((dest) => ({
      dest,
      match: evaluateDestinationMatch(dest, state.preferences, state.exchangeRates, travelMonth),
    }));
  }, [allDestinations, state.preferences, state.exchangeRates, travelMonth]);

  const filtered = useMemo(() => {
    return evaluated.filter(({ dest, match }) => {
      if (continent === 'all' && hideExploratory && dest.continent === 'Exploratory') return false;
      if (continent !== 'all' && dest.continent !== continent) return false;
      if (country !== 'all' && dest.country !== country) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        if (
          !dest.city.toLowerCase().includes(q) &&
          !dest.country.toLowerCase().includes(q) &&
          !dest.summary.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      if (maxBudget > 0 && (match.estimatedMonthlyPreferred === undefined || match.estimatedMonthlyPreferred > maxBudget)) {
        return false;
      }
      if (workCompatibleOnly && !match.workHoursCompatible) return false;
      if (internetFilter === 'good_plus' && !['excellent', 'good'].includes(dest.internetReliability)) return false;
      if (coworkingFilter === 'good_plus' && !['excellent', 'good'].includes(dest.coworkingAvailability)) return false;
      if (safetyFilter === 'high_only' && dest.touristSafety !== 'high') return false;
      if (weatherFilter === 'recommended') {
        const mc = dest.monthlyClimate.find((m) => m.month === travelMonth);
        if (mc?.status !== 'recommended') return false;
      }
      if (dnVisaOnly && dest.immigration.digitalNomadVisaAvailable !== true) return false;
      if (beachesOnly && !dest.hasBeaches) return false;
      if (mountainsOnly && !dest.hasMountains) return false;
      if (transitOnly && !['excellent', 'good'].includes(dest.publicTransport)) return false;
      if (nomadHubOnly && !['excellent', 'good'].includes(dest.nomadCommunity)) return false;
      return true;
    });
  }, [
    evaluated,
    continent,
    hideExploratory,
    country,
    search,
    maxBudget,
    workCompatibleOnly,
    internetFilter,
    coworkingFilter,
    safetyFilter,
    weatherFilter,
    travelMonth,
    dnVisaOnly,
    beachesOnly,
    mountainsOnly,
    transitOnly,
    nomadHubOnly,
  ]);

  const mapAsPlaces: SavedPlace[] = useMemo(
    () =>
      // Cities added without coordinates are stored as 0,0
      filtered.filter(({ dest }) => dest.lat !== 0 || dest.lng !== 0).map(({ dest }) => ({
        id: dest.id,
        name: `${dest.city}, ${dest.country}`,
        category: dest.hasBeaches ? 'beach' : dest.hasMountains ? 'hiking_trail' : 'tourist_attraction',
        country: dest.country,
        city: dest.city,
        destinationId: dest.id,
        lat: dest.lat,
        lng: dest.lng,
        providerLinks: [],
        photoUrls: [],
        notes: dest.summary,
        priceCurrency: state.preferences.preferredCurrency,
        pricingFrequency: 'month',
        datePrices: [],
        tags: [],
        source: dest.dataStatus,
        priority: 'medium',
        status: 'interested',
        collectionIds: [],
        tripIds: [],
        createdAt: dest.createdAt,
        updatedAt: dest.updatedAt,
      })),
    [filtered, state.preferences.preferredCurrency]
  );

  const toggleCompare = (id: string) => {
    setCompareIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 4 ? [...prev, id] : prev
    );
  };

  const handleImportResearch = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const imported = parseDestinationResearchImport(importText, importFormat);
      if (imported.length === 0) {
        setImportStatus('No valid destination rows found.');
        return;
      }
      importCustomDestinations(imported);
      setImportStatus(`Imported ${imported.length} destination research record(s) locally.`);
      setImportText('');
    } catch (err) {
      setImportStatus(err instanceof Error ? err.message : 'Failed to parse research file.');
    }
  };

  const comparedDestinations = compareIds
    .map((id) => evaluated.find((e) => e.dest.id === id))
    .filter(Boolean) as { dest: Destination; match: ReturnType<typeof evaluateDestinationMatch> }[];

  return (
    <div className="space-y-5">
      {/* Header & Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Explore Destinations
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Open a country to see its cities, or research somewhere new ({allDestinations.length} cities so far; unknowns clearly marked).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
          {[
            { id: 'countries', label: 'Countries', icon: Globe2 },
            { id: 'inbox', label: unsortedCount ? `Inbox (${unsortedCount})` : 'Inbox', icon: Inbox },
            { id: 'discover', label: 'Discover', icon: Search },
            { id: 'calendar', label: 'Seasonal Calendar', icon: Calendar },
            { id: 'compare', label: `Compare (${compareIds.length})`, icon: Columns },
            { id: 'import', label: 'Import Research', icon: Upload },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id as typeof subTab)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  subTab === t.id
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
      </div>

      {subTab === 'countries' && (
        <CountriesPanel
          selectedId={countryId}
          onSelect={onSelectCountry}
          onOpenDestination={onOpenDestination}
          onSavePlace={onSavePlace}
        />
      )}

      {subTab === 'inbox' && <ResearchInbox />}

      {/* DISCOVER TAB */}
      {subTab === 'discover' && (
        <div className="space-y-4">
          {/* Filter Panel */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-[#111B2E]">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="relative lg:col-span-2">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search city, country, or lifestyle…"
                  aria-label="Search destinations"
                  className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <select
                aria-label="Filter by region"
                value={continent}
                onChange={(e) => {
                  setContinent(e.target.value as Continent | 'all');
                  setCountry('all');
                }}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value="all">Asia &amp; South America</option>
                <option value="Asia">Asia</option>
                <option value="South America">South America</option>
                <option value="Exploratory">Exploratory (Guianas)</option>
              </select>
              <select
                aria-label="Filter by country"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value="all">All countries</option>
                {countries.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <select
                aria-label="Travel month"
                value={travelMonth}
                onChange={(e) => setTravelMonth(Number(e.target.value))}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                {MONTH_LABELS.map((m, idx) => (
                  <option key={m} value={idx + 1}>Travel month: {m}</option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                aria-label="Maximum monthly cost"
                value={maxBudget}
                onChange={(e) => setMaxBudget(Number(e.target.value))}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value={0}>Any monthly cost</option>
                <option value={1000}>Under {formatMoney(1000, state.preferences.preferredCurrency)}/mo</option>
                <option value={1500}>Under {formatMoney(1500, state.preferences.preferredCurrency)}/mo</option>
                <option value={2000}>Under {formatMoney(2000, state.preferences.preferredCurrency)}/mo</option>
              </select>

              {[
                { active: workCompatibleOnly, toggle: () => setWorkCompatibleOnly(!workCompatibleOnly), label: 'Working hours fit' },
                { active: internetFilter === 'good_plus', toggle: () => setInternetFilter(internetFilter === 'all' ? 'good_plus' : 'all'), label: 'Good+ internet' },
                { active: coworkingFilter === 'good_plus', toggle: () => setCoworkingFilter(coworkingFilter === 'all' ? 'good_plus' : 'all'), label: 'Coworking hubs' },
                { active: safetyFilter === 'high_only', toggle: () => setSafetyFilter(safetyFilter === 'all' ? 'high_only' : 'all'), label: 'High safety' },
                { active: weatherFilter === 'recommended', toggle: () => setWeatherFilter(weatherFilter === 'all' ? 'recommended' : 'all'), label: `Best weather (${MONTH_LABELS[travelMonth - 1]})` },
                { active: dnVisaOnly, toggle: () => setDnVisaOnly(!dnVisaOnly), label: 'Nomad visa' },
                { active: beachesOnly, toggle: () => setBeachesOnly(!beachesOnly), label: 'Beaches' },
                { active: mountainsOnly, toggle: () => setMountainsOnly(!mountainsOnly), label: 'Mountains' },
                { active: transitOnly, toggle: () => setTransitOnly(!transitOnly), label: 'Public transport' },
                { active: nomadHubOnly, toggle: () => setNomadHubOnly(!nomadHubOnly), label: 'Nomad community' },
              ].map((btn) => (
                <button
                  key={btn.label}
                  type="button"
                  onClick={btn.toggle}
                  className={`rounded-lg border px-2.5 py-1.5 font-medium transition-colors whitespace-nowrap ${
                    btn.active
                      ? 'border-teal-600 bg-teal-600 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  {btn.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs dark:border-slate-800">
              <div className="flex items-center gap-3 text-slate-500 dark:text-slate-400">
                <span className="tabular-nums font-medium text-slate-800 dark:text-slate-200">
                  {filtered.length} destinations shown
                </span>
                {continent === 'all' && (
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={!hideExploratory}
                      onChange={(e) => setHideExploratory(!e.target.checked)}
                      className="accent-teal-600"
                    />
                    Include exploratory (Suriname, Guyana, French Guiana)
                  </label>
                )}
              </div>

              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                    viewMode === 'list' ? 'bg-white text-slate-900 shadow-xs dark:bg-teal-600 dark:text-white' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <List className="h-3.5 w-3.5" /> List
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('map')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                    viewMode === 'map' ? 'bg-white text-slate-900 shadow-xs dark:bg-teal-600 dark:text-white' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <MapIcon className="h-3.5 w-3.5" /> Map
                </button>
              </div>
            </div>
          </div>

          {viewMode === 'map' ? (
            <InteractiveMap
              places={mapAsPlaces}
              theme={state.theme}
              showWalkingFilter={false}
              heightClass="h-[520px]"
              centerOverride={{ lat: 15, lng: 102, zoom: 3 }}
              onSelectPlace={(p) => onOpenDestination(p.id)}
            />
          ) : filtered.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-[#111B2E]">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                No destinations match those combined filters.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Try broadening your weather month, budget cap, or safety/visa filters.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filtered.map(({ dest, match }) => {
                const isSaved = state.savedDestinationIds.includes(dest.id);
                const isCompared = compareIds.includes(dest.id);
                const recommendedMonths = dest.monthlyClimate
                  .filter((m) => m.status === 'recommended')
                  .map((m) => MONTH_LABELS[m.month - 1]);
                const safeMeta = safetyTone(dest.touristSafety);
                const netMeta = ratingTone(dest.internetReliability);
                const rwMeta = remoteWorkPermissionMeta(dest.immigration.remoteWorkingPermission);

                return (
                  <article
                    key={dest.id}
                    className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white transition-colors hover:border-teal-500/50 dark:border-slate-800 dark:bg-[#111B2E]"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenDestination(dest.id)}
                      className="block text-left"
                      aria-label={`Open ${dest.city}, ${dest.country} profile`}
                    >
                      <DestinationVisual destination={dest} className="h-40" />
                    </button>

                    <div className="flex flex-1 flex-col p-4">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                          {match.estimatedMonthlyPreferred !== undefined
                            ? `~${formatMoney(match.estimatedMonthlyPreferred, state.preferences.preferredCurrency)}/mo`
                            : 'Budget: Unknown'}
                        </span>
                        <span
                          className={`font-mono font-semibold tabular-nums ${
                            match.score === null
                              ? 'text-slate-500'
                              : match.cappedByRisk
                                ? 'text-amber-700 dark:text-amber-400'
                                : match.score >= 75
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {match.score !== null ? `${match.score}% match` : 'Score: Unknown'}
                        </span>
                      </div>

                      <div className="mt-2.5 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                        <div className="flex justify-between">
                          <span className="text-slate-500">Local work hours ({MONTH_LABELS[travelMonth - 1]})</span>
                          <span className="font-mono font-medium tabular-nums text-slate-900 dark:text-white">
                            {match.localWorkHoursLabel}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Recommended months</span>
                          <span className="truncate max-w-[165px] text-right font-medium text-slate-800 dark:text-slate-200">
                            {recommendedMonths.length > 0 ? recommendedMonths.slice(0, 5).join(', ') : 'Unknown'}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Internet / Safety</span>
                          <span className="font-medium">
                            {netMeta.label} · {safeMeta.label}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Nomad visa</span>
                          <span className="font-medium">
                            {dest.immigration.digitalNomadVisaAvailable === true
                              ? 'Available'
                              : dest.immigration.digitalNomadVisaAvailable === false
                                ? 'None'
                                : 'Unknown'}
                          </span>
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-1.5">
                        <SemanticLabel tone={rwMeta.tone}>{rwMeta.label}</SemanticLabel>
                        {match.cappedByRisk && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                            <AlertTriangle className="h-3 w-3" /> Check warnings
                          </span>
                        )}
                      </div>

                      <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => onOpenDestination(dest.id)}
                          className="text-xs font-semibold text-teal-700 hover:underline dark:text-teal-400"
                        >
                          View full profile
                        </button>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => toggleCompare(dest.id)}
                            className={`rounded-md border px-2 py-1 text-[11px] font-medium ${
                              isCompared
                                ? 'border-teal-600 bg-teal-600/10 text-teal-800 dark:text-teal-300'
                                : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {isCompared ? 'Comparing' : 'Compare'}
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleSaveDestination(dest.id)}
                            aria-label={isSaved ? `Unsave ${dest.city}` : `Save ${dest.city}`}
                            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                              isSaved
                                ? 'bg-[#0F1E36] text-white dark:bg-teal-600'
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200'
                            }`}
                          >
                            <Bookmark className="h-3 w-3" />
                            {isSaved ? 'Saved' : 'Save'}
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SEASONAL TRAVEL CALENDAR TAB */}
      {subTab === 'calendar' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111B2E]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  January–December Seasonal Travel Calendar
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Historical climate patterns (monsoons, burning seasons, typhoons, extreme heat, crowds). Select any month column to filter recommended cities.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <SemanticLabel tone="green">Recommended</SemanticLabel>
                <SemanticLabel tone="amber">Good</SemanticLabel>
                <SemanticLabel tone="red">Less favourable</SemanticLabel>
                <SemanticLabel tone="grey">Unknown</SemanticLabel>
              </div>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-slate-500 dark:border-slate-800">
                    <th className="py-2 pr-3 font-semibold">Destination</th>
                    {MONTH_LABELS.map((m, idx) => (
                      <th key={m} className="px-1 py-2 text-center">
                        <button
                          type="button"
                          onClick={() => setTravelMonth(idx + 1)}
                          className={`rounded px-1.5 py-0.5 font-semibold ${
                            travelMonth === idx + 1
                              ? 'bg-[#0F1E36] text-white dark:bg-teal-600'
                              : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {m}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {allDestinations
                    .filter((d) => d.dataStatus === 'demonstration')
                    .map((dest) => (
                      <tr key={dest.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 pr-3">
                          <button
                            type="button"
                            onClick={() => onOpenDestination(dest.id)}
                            className="font-semibold text-slate-900 hover:text-teal-700 dark:text-white dark:hover:text-teal-400 text-left"
                          >
                            {dest.city}
                            <span className="block text-[11px] font-normal text-slate-500">
                              {dest.country}
                            </span>
                          </button>
                        </td>
                        {dest.monthlyClimate.map((mc) => {
                          const meta = climateTone(mc.status);
                          const cellClass =
                            mc.status === 'recommended'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-900'
                              : mc.status === 'good'
                                ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900'
                                : mc.status === 'less_favourable'
                                  ? 'bg-red-50 text-red-800 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-900'
                                  : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700';
                          return (
                            <td key={mc.month} className="p-1 text-center">
                              <div
                                title={`${dest.city} (${MONTH_LABELS[mc.month - 1]}): ${mc.reason}`}
                                className={`rounded border px-1 py-1 text-[10px] font-semibold ${cellClass} ${
                                  mc.month === travelMonth ? 'ring-2 ring-[#0F1E36] dark:ring-teal-400' : ''
                                }`}
                              >
                                {meta.short}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>

            {/* Selected month detailed explanations */}
            <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-800">
              <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                {MONTH_LABELS[travelMonth - 1]} climate reasons &amp; hazards
              </h3>
              <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {allDestinations
                  .filter((d) => d.dataStatus === 'demonstration')
                  .slice(0, 9)
                  .map((d) => {
                    const mc = d.monthlyClimate[travelMonth - 1];
                    const meta = climateTone(mc.status);
                    return (
                      <div key={d.id} className="rounded-lg border border-slate-200 p-2.5 text-xs dark:border-slate-800">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-900 dark:text-white">{d.city}</span>
                          <SemanticLabel tone={meta.tone}>{meta.label}</SemanticLabel>
                        </div>
                        <p className="mt-1 text-slate-600 dark:text-slate-300">{mc.reason}</p>
                      </div>
                    );
                  })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* COMPARE DESTINATIONS TAB */}
      {subTab === 'compare' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111B2E]">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Side-by-side Destination Comparison ({MONTH_LABELS[travelMonth - 1]})
            </h2>
            <p className="text-xs text-slate-500">Select up to 4 cities from the Discover tab.</p>
          </div>
          {comparedDestinations.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              Click “Compare” on any destination cards to view them side by side.
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[640px] text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800">
                    <th className="py-2 pr-4 text-left text-slate-500">Criterion</th>
                    {comparedDestinations.map(({ dest }) => (
                      <th key={dest.id} className="px-3 py-2 text-left font-bold text-slate-900 dark:text-white">
                        {dest.city}, {dest.country}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  <tr>
                    <td className="py-2.5 pr-4 text-slate-500">Estimated monthly budget</td>
                    {comparedDestinations.map(({ dest, match }) => (
                      <td key={dest.id} className="px-3 py-2.5 font-mono font-semibold tabular-nums">
                        {match.estimatedMonthlyPreferred !== undefined
                          ? formatMoney(match.estimatedMonthlyPreferred, state.preferences.preferredCurrency)
                          : 'Unknown'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-slate-500">Local working hours</td>
                    {comparedDestinations.map(({ dest, match }) => (
                      <td key={dest.id} className="px-3 py-2.5 font-mono tabular-nums">
                        {match.localWorkHoursLabel}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-slate-500">Internet reliability</td>
                    {comparedDestinations.map(({ dest }) => (
                      <td key={dest.id} className="px-3 py-2.5">{ratingTone(dest.internetReliability).label}</td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-slate-500">Coworking availability</td>
                    {comparedDestinations.map(({ dest }) => (
                      <td key={dest.id} className="px-3 py-2.5">{ratingTone(dest.coworkingAvailability).label}</td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-slate-500">Tourist safety</td>
                    {comparedDestinations.map(({ dest }) => (
                      <td key={dest.id} className="px-3 py-2.5">{safetyTone(dest.touristSafety).label}</td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-slate-500">Remote-working permission</td>
                    {comparedDestinations.map(({ dest }) => (
                      <td key={dest.id} className="px-3 py-2.5">
                        {remoteWorkPermissionMeta(dest.immigration.remoteWorkingPermission).label}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-slate-500">{MONTH_LABELS[travelMonth - 1]} climate</td>
                    {comparedDestinations.map(({ dest }) => (
                      <td key={dest.id} className="px-3 py-2.5">
                        {climateTone(dest.monthlyClimate[travelMonth - 1]?.status || 'unknown').label}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-slate-500">Personal match score</td>
                    {comparedDestinations.map(({ dest, match }) => (
                      <td key={dest.id} className="px-3 py-2.5 font-mono font-bold tabular-nums">
                        {match.score !== null ? `${match.score}/100 (${match.statusLabel})` : 'Unknown'}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* IMPORT RESEARCH TAB */}
      {subTab === 'import' && (
        <form
          onSubmit={handleImportResearch}
          className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-[#111B2E]"
        >
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Import Additional Destination Research (CSV or JSON)
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Migrate research from Notion or spreadsheets. Unprovided visa, safety, internet, and cost fields are strictly marked as awaiting research.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setImportFormat('csv')}
              className={`rounded-lg px-3 py-1.5 font-medium ${
                importFormat === 'csv' ? 'bg-[#0F1E36] text-white dark:bg-teal-600' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              CSV
            </button>
            <button
              type="button"
              onClick={() => setImportFormat('json')}
              className={`rounded-lg px-3 py-1.5 font-medium ${
                importFormat === 'json' ? 'bg-[#0F1E36] text-white dark:bg-teal-600' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              JSON
            </button>
          </div>
          <textarea
            rows={6}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder={
              importFormat === 'csv'
                ? 'city,country,continent,timeZone,lat,lng,summary\nLisbon,Portugal,Asia,Europe/Lisbon,38.7223,-9.1393,Sunny Atlantic base'
                : '[{"city":"Tbilisi","country":"Georgia","continent":"Asia","timeZone":"Asia/Tbilisi","lat":41.7151,"lng":44.8271,"summary":"Walkable Caucasus hub"}]'
            }
            className="w-full rounded-xl border border-slate-300 bg-white p-3 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
          {importStatus && (
            <p className="text-xs font-medium text-teal-700 dark:text-teal-400 flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5" /> {importStatus}
            </p>
          )}
          <button
            type="submit"
            className="rounded-xl bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700"
          >
            Import Destination Records
          </button>
        </form>
      )}
    </div>
  );
};
