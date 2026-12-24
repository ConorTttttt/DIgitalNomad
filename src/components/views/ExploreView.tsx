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
  CloudSun,
  Flag as FlagIcon,
} from 'lucide-react';
import { useNomad } from '../../context/NomadContext';
import type { Continent, Destination, SavedPlace } from '../../types/nomad';
import { evaluateDestinationMatch } from '../../utils/destinationScoring';
import { formatMoney } from '../../utils/budgetEngine';
import { parseDestinationResearchImport } from '../../services/storageAdapter';
import { CountriesPanel } from './CountriesPanel';
import { BeenPanel } from './BeenPanel';
import { ResearchInbox } from './ResearchPanel';
import { InteractiveMap } from '../shared/InteractiveMap';
import { WeatherComparePanel } from '../shared/WeatherComparePanel';
import { weatherAriaSuffix, WeatherPill } from '../shared/WeatherDisplay';
import { useTemperatureUnit, useWeather } from '../../hooks/useWeather';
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
  const [subTab, setSubTab] = useState<'countries' | 'been' | 'inbox' | 'discover' | 'calendar' | 'compare' | 'import'>('countries');
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');

  const [weatherOpen, setWeatherOpen] = useState(false);
  const temperatureUnit = useTemperatureUnit();
  // One batch for every city, so changing filters never sends another request
  const liveWeather = useWeather(allDestinations, subTab === 'discover' && viewMode === 'list');

  // Filter controls
  const [search, setSearch] = useState('');
  const [continent, setContinent] = useState<Continent | 'all'>('all');
  const [country, setCountry] = useState<string>('all');
  const [travelMonth, setTravelMonth] = useState<number>(3);
  const [maxBudget, setMaxBudget] = useState<number>(0);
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
      filtered.filter(({ dest }) => dest.lat !== 0 || dest.lng !== 0).map(({ dest, match }) => {
        const isSaved = state.savedDestinationIds.includes(dest.id);
        return {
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
          price: match.estimatedMonthlyPreferred,
          priceCurrency: state.preferences.preferredCurrency,
          pricingFrequency: 'month',
          datePrices: [],
          tags: match.score !== null ? [`${match.score}% match`] : [],
          source: dest.dataStatus,
          priority: 'medium',
          status: isSaved ? 'favourite' : 'interested',
          collectionIds: [],
          tripIds: [],
          createdAt: dest.createdAt,
          updatedAt: dest.updatedAt,
        };
      }),
    [filtered, state.preferences.preferredCurrency, state.savedDestinationIds]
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
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#1C1917] dark:text-[#F5F2EB]">
            Explore Destinations
          </h1>
          <p className="mt-0.5 text-xs text-[#57534E] dark:text-[#A8A29E]">
            Open a country to see its cities, or research somewhere new ({allDestinations.length} cities so far; unknowns clearly marked).
          </p>
        </div>

        <button
          type="button"
          onClick={() => setWeatherOpen(true)}
          className="we-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold"
        >
          <CloudSun className="h-3.5 w-3.5" strokeWidth={1.5} />
          Compare Weather
        </button>

        <div className="flex max-w-full items-center gap-1 overflow-x-auto rounded-[12px] bg-[#EFECE6] p-1 sm:flex-wrap dark:bg-[#2A2723]">
          {[
            { id: 'countries', label: 'Countries', icon: Globe2 },
            { id: 'been', label: 'Been', icon: FlagIcon },
            { id: 'inbox', label: unsortedCount ? `Inbox (${unsortedCount})` : 'Inbox', icon: Inbox },
            { id: 'discover', label: 'Discover', icon: Search },
            { id: 'calendar', label: 'Seasonal Calendar', icon: Calendar },
            { id: 'compare', label: `Compare (${compareIds.length})`, icon: Columns },
            { id: 'import', label: 'Import Research', icon: Upload },
          ].map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id as typeof subTab)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-[10px] px-3 py-1.5 text-xs font-medium transition-colors duration-150 ease-out whitespace-nowrap ${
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
      </div>

      {subTab === 'countries' && (
        <CountriesPanel
          selectedId={countryId}
          onSelect={onSelectCountry}
          onOpenDestination={onOpenDestination}
          onSavePlace={onSavePlace}
        />
      )}

      {subTab === 'been' && (
        <BeenPanel
          onSelectCountry={(id) => {
            onSelectCountry(id);
            setSubTab('countries');
          }}
        />
      )}

      {subTab === 'inbox' && <ResearchInbox />}

      {/* DISCOVER TAB */}
      {subTab === 'discover' && (
        <div className="space-y-4">
          {/* Filter Panel */}
          <div className="we-card p-4 space-y-3.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="relative lg:col-span-2">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#57534E] dark:text-[#A8A29E]" strokeWidth={1.5} />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search city, country, or lifestyle…"
                  aria-label="Search destinations"
                  className="we-input w-full py-2 pl-9 pr-3 text-sm"
                />
              </div>
              <select
                aria-label="Filter by region"
                value={continent}
                onChange={(e) => {
                  setContinent(e.target.value as Continent | 'all');
                  setCountry('all');
                }}
                className="we-input px-3 py-2 text-sm"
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
                className="we-input px-3 py-2 text-sm"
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
                className="we-input px-3 py-2 text-sm"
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
                className="we-input px-3 py-1.5 text-xs font-mono"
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
                  className={`px-3 py-1.5 font-medium whitespace-nowrap ${
                    btn.active ? 'we-chip-sage font-semibold' : 'we-chip-neutral'
                  }`}
                >
                  {btn.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2DDD5] pt-3 text-xs dark:border-[#332F2A]">
              <div className="flex flex-wrap items-center gap-3 text-[#57534E] dark:text-[#A8A29E]">
                <span className="font-mono tabular-nums font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
                  {filtered.length} destinations shown
                </span>
                {continent === 'all' && (
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={!hideExploratory}
                      onChange={(e) => setHideExploratory(!e.target.checked)}
                      className="h-4 w-4 rounded accent-[#2F5D50] dark:accent-[#52947E]"
                    />
                    Include exploratory (Suriname, Guyana, French Guiana)
                  </label>
                )}
              </div>

              <div className="flex items-center gap-1 rounded-[10px] bg-[#EFECE6] p-0.5 dark:bg-[#2A2723]">
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  className={`inline-flex items-center gap-1 rounded-[8px] px-2.5 py-1 text-xs font-medium transition-colors duration-150 ease-out ${
                    viewMode === 'list'
                      ? 'bg-[#FFFFFF] text-[#1C1917] shadow-xs dark:bg-[#201E1B] dark:text-[#F5F2EB]'
                      : 'text-[#57534E] dark:text-[#A8A29E]'
                  }`}
                >
                  <List className="h-3.5 w-3.5" strokeWidth={1.5} /> List
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('map')}
                  className={`inline-flex items-center gap-1 rounded-[8px] px-2.5 py-1 text-xs font-medium transition-colors duration-150 ease-out ${
                    viewMode === 'map'
                      ? 'bg-[#FFFFFF] text-[#1C1917] shadow-xs dark:bg-[#201E1B] dark:text-[#F5F2EB]'
                      : 'text-[#57534E] dark:text-[#A8A29E]'
                  }`}
                >
                  <MapIcon className="h-3.5 w-3.5" strokeWidth={1.5} /> Map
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
            <div className="we-card p-8 text-center">
              <p className="text-sm font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
                No destinations match those combined filters.
              </p>
              <p className="mt-1 text-xs text-[#57534E] dark:text-[#A8A29E]">
                Try broadening your weather month, budget cap, or safety/visa filters.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
              {filtered.map(({ dest, match }) => {
                const isSaved = state.savedDestinationIds.includes(dest.id);
                const isCompared = compareIds.includes(dest.id);
                const recommendedMonths = dest.monthlyClimate
                  .filter((m) => m.status === 'recommended')
                  .map((m) => MONTH_LABELS[m.month - 1]);
                const safeMeta = safetyTone(dest.touristSafety);
                const netMeta = ratingTone(dest.internetReliability);
                const rwMeta = remoteWorkPermissionMeta(dest.immigration.remoteWorkingPermission);

                const cardTags = [
                  dest.hasBeaches ? 'Beaches' : null,
                  dest.hasMountains ? 'Mountains' : null,
                  dest.immigration.digitalNomadVisaAvailable ? 'Nomad visa' : null,
                ].filter(Boolean) as string[];

                return (
                  <article
                    key={dest.id}
                    className="we-card group flex flex-col overflow-hidden hover:border-[#2F5D50]/45 dark:hover:border-[#52947E]/50"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenDestination(dest.id)}
                      className="block text-left"
                      aria-label={`Open ${dest.city}, ${dest.country} profile${weatherAriaSuffix(liveWeather.data[dest.id], temperatureUnit, liveWeather.now)}`}
                    >
                      <DestinationVisual
                        destination={dest}
                        className="h-48"
                        matchScore={match.score}
                        cappedByRisk={match.cappedByRisk}
                        tags={cardTags}
                        topLeftBadge={
                          <>
                            {isSaved && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-[#52947E]/50 bg-[#2F5D50]/85 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-md">
                                <Bookmark className="h-3 w-3" strokeWidth={1.5} />
                                Saved
                              </span>
                            )}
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

                    <div className="flex flex-1 flex-col p-4">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono text-sm font-semibold text-[#1C1917] dark:text-[#F5F2EB] tabular-nums">
                          {match.estimatedMonthlyPreferred !== undefined
                            ? `~${formatMoney(match.estimatedMonthlyPreferred, state.preferences.preferredCurrency)}/mo`
                            : 'Budget: Unknown'}
                        </span>
                        <span className="font-mono text-[11px] font-medium text-[#57534E] dark:text-[#A8A29E] tabular-nums">
                          {match.localWorkHoursLabel}
                        </span>
                      </div>

                      <div className="mt-3 space-y-1.5 text-xs text-[#57534E] dark:text-[#A8A29E]">
                        <div className="flex justify-between gap-2">
                          <span>Recommended months</span>
                          <span className="truncate max-w-[165px] text-right font-medium text-[#1C1917] dark:text-[#F5F2EB]">
                            {recommendedMonths.length > 0 ? recommendedMonths.slice(0, 5).join(', ') : 'Unknown'}
                          </span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span>Internet / Safety</span>
                          <span className="font-medium text-[#1C1917] dark:text-[#F5F2EB]">
                            {netMeta.label} · {safeMeta.label}
                          </span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span>Nomad visa</span>
                          <span className="font-medium text-[#1C1917] dark:text-[#F5F2EB]">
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
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#B45309] dark:text-[#F59E0B]">
                            <AlertTriangle className="h-3 w-3" strokeWidth={1.5} /> Check warnings
                          </span>
                        )}
                      </div>

                      <div className="mt-auto pt-4 flex items-center justify-between gap-2 border-t border-[#E2DDD5] dark:border-[#332F2A] mt-4">
                        <button
                          type="button"
                          onClick={() => onOpenDestination(dest.id)}
                          className="text-xs font-semibold text-[#2F5D50] hover:underline dark:text-[#52947E]"
                        >
                          View full profile
                        </button>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => toggleCompare(dest.id)}
                            className={`px-2.5 py-1 text-[11px] font-medium ${
                              isCompared ? 'we-chip-sage font-semibold' : 'we-chip-neutral'
                            }`}
                          >
                            {isCompared ? 'Comparing' : 'Compare'}
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleSaveDestination(dest.id)}
                            aria-label={isSaved ? `Unsave ${dest.city}` : `Save ${dest.city}`}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold ${
                              isSaved ? 'we-chip-sage' : 'we-chip-neutral'
                            }`}
                          >
                            <Bookmark className="h-3 w-3" strokeWidth={1.5} />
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
          <div className="we-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-sm font-bold text-[#1C1917] dark:text-[#F5F2EB]">
                  January–December Seasonal Travel Calendar
                </h2>
                <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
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
                  <tr className="border-b border-[#E2DDD5] text-left text-[#57534E] dark:border-[#332F2A] dark:text-[#A8A29E]">
                    <th className="py-2 pr-3 font-semibold">Destination</th>
                    {MONTH_LABELS.map((m, idx) => (
                      <th key={m} className="px-1 py-2 text-center">
                        <button
                          type="button"
                          onClick={() => setTravelMonth(idx + 1)}
                          className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold transition-colors duration-150 ease-out ${
                            travelMonth === idx + 1
                              ? 'we-chip-sage'
                              : 'hover:bg-[#EFECE6] dark:hover:bg-[#2A2723]'
                          }`}
                        >
                          {m}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2DDD5]/70 dark:divide-[#332F2A]">
                  {allDestinations
                    .filter((d) => d.dataStatus === 'demonstration')
                    .map((dest) => (
                      <tr key={dest.id} className="hover:bg-[#EFECE6]/50 dark:hover:bg-[#2A2723]/50">
                        <td className="py-2.5 pr-3">
                          <button
                            type="button"
                            onClick={() => onOpenDestination(dest.id)}
                            className="font-semibold text-[#1C1917] hover:text-[#2F5D50] dark:text-[#F5F2EB] dark:hover:text-[#52947E] text-left"
                          >
                            {dest.city}
                            <span className="block text-[11px] font-normal text-[#57534E] dark:text-[#A8A29E]">
                              {dest.country}
                            </span>
                          </button>
                        </td>
                        {dest.monthlyClimate.map((mc) => {
                          const meta = climateTone(mc.status);
                          const cellClass =
                            mc.status === 'recommended'
                              ? 'bg-[#2F5D50]/12 text-[#2F5D50] border-[#2F5D50]/25 dark:bg-[#52947E]/15 dark:text-[#52947E] dark:border-[#52947E]/30'
                              : mc.status === 'good'
                                ? 'bg-[#B45309]/10 text-[#B45309] border-[#B45309]/25 dark:bg-[#F59E0B]/15 dark:text-[#F59E0B] dark:border-[#F59E0B]/30'
                                : mc.status === 'less_favourable'
                                  ? 'bg-[#B91C1C]/10 text-[#B91C1C] border-[#B91C1C]/25 dark:bg-[#EF4444]/15 dark:text-[#EF4444] dark:border-[#EF4444]/30'
                                  : 'bg-[#EFECE6] text-[#57534E] border-[#E2DDD5] dark:bg-[#2A2723] dark:text-[#A8A29E] dark:border-[#332F2A]';
                          return (
                            <td key={mc.month} className="p-1 text-center">
                              <div
                                title={`${dest.city} (${MONTH_LABELS[mc.month - 1]}): ${mc.reason}`}
                                className={`rounded-full border px-1.5 py-1 text-[10px] font-semibold ${cellClass} ${
                                  mc.month === travelMonth ? 'ring-1.5 ring-[#2F5D50] dark:ring-[#52947E]' : ''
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
            <div className="mt-5 border-t border-[#E2DDD5] pt-4 dark:border-[#332F2A]">
              <h3 className="font-display text-xs font-bold text-[#1C1917] dark:text-[#F5F2EB]">
                {MONTH_LABELS[travelMonth - 1]} climate reasons &amp; hazards
              </h3>
              <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {allDestinations
                  .filter((d) => d.dataStatus === 'demonstration')
                  .slice(0, 9)
                  .map((d) => {
                    const mc = d.monthlyClimate[travelMonth - 1];
                    const meta = climateTone(mc.status);
                    return (
                      <div key={d.id} className="rounded-[12px] border border-[#E2DDD5] bg-[#EFECE6]/45 p-3 text-xs dark:border-[#332F2A] dark:bg-[#2A2723]/55">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#1C1917] dark:text-[#F5F2EB]">{d.city}</span>
                          <SemanticLabel tone={meta.tone}>{meta.label}</SemanticLabel>
                        </div>
                        <p className="mt-1.5 text-[#57534E] dark:text-[#A8A29E]">{mc.reason}</p>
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
        <div className="we-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E2DDD5] dark:border-[#332F2A]">
            <h2 className="font-display text-sm font-bold text-[#1C1917] dark:text-[#F5F2EB]">
              Side-by-side Destination Comparison ({MONTH_LABELS[travelMonth - 1]})
            </h2>
            <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">Select up to 4 cities from the Discover tab.</p>
          </div>
          {comparedDestinations.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#57534E] dark:text-[#A8A29E]">
              Click “Compare” on any destination cards to view them side by side.
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[640px] text-xs">
                <thead>
                  <tr className="border-b border-[#E2DDD5] dark:border-[#332F2A]">
                    <th className="py-2 pr-4 text-left text-[#57534E] dark:text-[#A8A29E]">Criterion</th>
                    {comparedDestinations.map(({ dest }) => (
                      <th key={dest.id} className="px-3 py-2 text-left font-bold text-[#1C1917] dark:text-[#F5F2EB]">
                        {dest.city}, {dest.country}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2DDD5]/70 dark:divide-[#332F2A]">
                  <tr>
                    <td className="py-2.5 pr-4 text-[#57534E] dark:text-[#A8A29E]">Estimated monthly budget</td>
                    {comparedDestinations.map(({ dest, match }) => (
                      <td key={dest.id} className="px-3 py-2.5 font-mono font-semibold tabular-nums text-[#1C1917] dark:text-[#F5F2EB]">
                        {match.estimatedMonthlyPreferred !== undefined
                          ? formatMoney(match.estimatedMonthlyPreferred, state.preferences.preferredCurrency)
                          : 'Unknown'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-[#57534E] dark:text-[#A8A29E]">Local working hours</td>
                    {comparedDestinations.map(({ dest, match }) => (
                      <td key={dest.id} className="px-3 py-2.5 font-mono tabular-nums text-[#1C1917] dark:text-[#F5F2EB]">
                        {match.localWorkHoursLabel}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-[#57534E] dark:text-[#A8A29E]">Internet reliability</td>
                    {comparedDestinations.map(({ dest }) => (
                      <td key={dest.id} className="px-3 py-2.5 text-[#1C1917] dark:text-[#F5F2EB]">{ratingTone(dest.internetReliability).label}</td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-[#57534E] dark:text-[#A8A29E]">Coworking availability</td>
                    {comparedDestinations.map(({ dest }) => (
                      <td key={dest.id} className="px-3 py-2.5 text-[#1C1917] dark:text-[#F5F2EB]">{ratingTone(dest.coworkingAvailability).label}</td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-[#57534E] dark:text-[#A8A29E]">Tourist safety</td>
                    {comparedDestinations.map(({ dest }) => (
                      <td key={dest.id} className="px-3 py-2.5 text-[#1C1917] dark:text-[#F5F2EB]">{safetyTone(dest.touristSafety).label}</td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-[#57534E] dark:text-[#A8A29E]">Remote-working permission</td>
                    {comparedDestinations.map(({ dest }) => (
                      <td key={dest.id} className="px-3 py-2.5 text-[#1C1917] dark:text-[#F5F2EB]">
                        {remoteWorkPermissionMeta(dest.immigration.remoteWorkingPermission).label}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-[#57534E] dark:text-[#A8A29E]">{MONTH_LABELS[travelMonth - 1]} climate</td>
                    {comparedDestinations.map(({ dest }) => (
                      <td key={dest.id} className="px-3 py-2.5 text-[#1C1917] dark:text-[#F5F2EB]">
                        {climateTone(dest.monthlyClimate[travelMonth - 1]?.status || 'unknown').label}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-[#57534E] dark:text-[#A8A29E]">Personal match score</td>
                    {comparedDestinations.map(({ dest, match }) => (
                      <td key={dest.id} className="px-3 py-2.5 font-mono font-bold tabular-nums text-[#2F5D50] dark:text-[#52947E]">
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
        <form onSubmit={handleImportResearch} className="we-card p-5 space-y-4">
          <div>
            <h2 className="font-display text-sm font-bold text-[#1C1917] dark:text-[#F5F2EB]">
              Import Additional Destination Research (CSV or JSON)
            </h2>
            <p className="mt-1 text-xs text-[#57534E] dark:text-[#A8A29E]">
              Migrate research from Notion or spreadsheets. Unprovided visa, safety, internet, and cost fields are strictly marked as awaiting research.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setImportFormat('csv')}
              className={`px-3.5 py-1.5 font-semibold ${
                importFormat === 'csv' ? 'we-chip-sage' : 'we-chip-neutral'
              }`}
            >
              CSV
            </button>
            <button
              type="button"
              onClick={() => setImportFormat('json')}
              className={`px-3.5 py-1.5 font-semibold ${
                importFormat === 'json' ? 'we-chip-sage' : 'we-chip-neutral'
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
            className="we-input w-full p-3 font-mono text-xs"
          />
          {importStatus && (
            <p className="text-xs font-medium text-[#2F5D50] dark:text-[#52947E] flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5" strokeWidth={1.5} /> {importStatus}
            </p>
          )}
          <button type="submit" className="we-btn-primary px-4 py-2 text-xs">
            Import Destination Records
          </button>
        </form>
      )}

      {weatherOpen && <WeatherComparePanel onClose={() => setWeatherOpen(false)} />}
    </div>
  );
};
