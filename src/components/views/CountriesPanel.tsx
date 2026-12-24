import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, Bookmark, CalendarPlus, Check, ChevronRight, CloudSun, MapPin, Plus, Search, Trash2 } from 'lucide-react';
import { useNomad } from '../../context/NomadContext';
import type { Continent, CurrencyCode, Destination } from '../../types/nomad';
import { useTemperatureUnit, useWeather } from '../../hooks/useWeather';
import { CURRENCY_SYMBOLS, formatMoney } from '../../utils/budgetEngine';
import {
  buildCountries,
  countryCode,
  countryImmigration,
  countryLowestCost,
  countrySeason,
  createDestination,
  isBuiltInDestination,
  placeIsInCity,
  type CountryRecord,
  type CountrySeason,
} from '../../utils/countries';
import { estimateMonthlyCost } from '../../utils/destinationScoring';
import { hasWeatherCoordinates } from '../../services/weatherService';
import { CityLocationPicker, type CityLocation } from '../shared/CityLocationPicker';
import { WeatherComparePanel } from '../shared/WeatherComparePanel';
import { WeatherAttribution } from '../shared/WeatherDisplay';
import { ContactsPanel } from './ContactsPanel';
import { PlanStayModal } from '../modals/PlanStayModal';
import { Flag } from '../shared/Flag';
import { buildBeenList } from '../../utils/beenList';
import { todayISO } from '../../utils/stayPlanning';
import { travelAdviceUrl } from '../../utils/travelAdvice';
import { CityWeather, CountryMoney } from './CountryPlanning';
import { AddResearch, ResearchList } from './ResearchPanel';
import { PLACE_CATEGORY_META, remoteWorkPermissionMeta, SemanticLabel } from '../shared/StatusText';

const CARD = 'we-card';
const FIELD =
  'mt-1 w-full we-input px-3 py-2 text-sm font-normal';
const LABEL = 'block text-xs font-semibold text-[#1C1917] dark:text-[#F5F2EB]';
const HEADING = 'text-sm font-bold text-[#1C1917] dark:text-white';
const PRIMARY = 'we-btn-primary px-3.5 py-2 text-xs';
const MUTED = 'text-[#57534E] dark:text-[#A8A29E]';
const SAGE = 'text-[#2F5D50] dark:text-[#52947E]';
const FACT = 'mt-0.5 font-mono font-semibold tabular-nums text-[#1C1917] dark:text-[#F5F2EB]';
const TIME_ZONES = Intl.supportedValuesOf('timeZone');

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The value shared by every item, or '' when they differ or there are none. */
const shared = (values: string[]) => (new Set(values).size === 1 ? values[0] : '');

interface CountriesPanelProps {
  selectedId: string | null;
  onSelect: (countryId: string | null) => void;
  onOpenDestination: (destinationId: string) => void;
  onSavePlace: (city: string, country: string) => void;
}

type SortKey = 'name' | 'season' | 'cost';
type Region = Continent | 'all';

interface ListFilters {
  search: string;
  region: Region;
  sort: SortKey;
  month: number;
}

const REGIONS: { id: Region; label: string }[] = [
  { id: 'all', label: 'All regions' },
  { id: 'Asia', label: 'Asia' },
  { id: 'South America', label: 'South America' },
  { id: 'Exploratory', label: 'Elsewhere' },
];

const SEASONS: Record<CountrySeason, { label: string; tone: 'green' | 'amber' | 'red' | 'grey'; rank: number }> = {
  recommended: { label: 'Best season', tone: 'green', rank: 0 },
  good: { label: 'Good season', tone: 'green', rank: 1 },
  varies: { label: 'Varies by city', tone: 'amber', rank: 2 },
  less_favourable: { label: 'Poor season', tone: 'red', rank: 3 },
  unknown: { label: 'Season unknown', tone: 'grey', rank: 4 },
};

const monthName = (month: number) =>
  new Intl.DateTimeFormat('en-GB', { month: 'long', timeZone: 'UTC' }).format(Date.UTC(2000, month - 1));

export const CountriesPanel: React.FC<CountriesPanelProps> = ({ selectedId, onSelect, ...actions }) => {
  const { state, allDestinations } = useNomad();
  const { savedPlaces, savedDestinationIds, destinationNotes, researchItems } = state;
  const countries = useMemo(
    () => buildCountries({ savedPlaces, savedDestinationIds, destinationNotes, researchItems }, allDestinations),
    [savedPlaces, savedDestinationIds, destinationNotes, researchItems, allDestinations]
  );
  const selected = countries.find((c) => c.id === selectedId);

  // Kept here so that coming back from a country returns to the same place in the list
  const [filters, setFilters] = useState<ListFilters>(() => ({
    search: '',
    region: 'all',
    sort: 'name',
    month: new Date().getMonth() + 1,
  }));
  const listScroll = useRef(0);
  const isOpen = selected !== undefined;

  useLayoutEffect(() => {
    if (isOpen) window.scrollTo({ top: 0 });
    else if (listScroll.current > 0) window.scrollTo({ top: listScroll.current });
  }, [isOpen, selectedId]);

  return selected ? (
    <CountryPage
      key={selected.id}
      country={selected}
      month={filters.month}
      onBack={() => onSelect(null)}
      {...actions}
    />
  ) : (
    <CountryList
      countries={countries}
      filters={filters}
      onChange={(change) => setFilters((f) => ({ ...f, ...change }))}
      onSelect={(id) => {
        listScroll.current = window.scrollY;
        onSelect(id);
      }}
    />
  );
};

const CountryList: React.FC<{
  countries: CountryRecord[];
  filters: ListFilters;
  onChange: (change: Partial<ListFilters>) => void;
  onSelect: (id: string) => void;
}> = ({ countries, filters, onChange, onSelect }) => {
  const { state } = useNomad();
  const { search, region, sort, month } = filters;
  const currency = state.preferences.preferredCurrency;
  const q = search.trim().toLowerCase();

  const isYours = (c: CountryRecord) =>
    c.saved ||
    c.notes !== '' ||
    c.places.length > 0 ||
    c.research.length > 0 ||
    c.cities.some(
      (d) =>
        state.savedDestinationIds.includes(d.id) ||
        state.trips.some((t) => t.stays.some((s) => s.destinationId === d.id))
    );

  // Searching covers the whole world; otherwise only countries with something in them are listed.
  const visible = countries
    .filter((c) =>
      q
        ? c.name.toLowerCase().includes(q) || c.cities.some((d) => d.city.toLowerCase().includes(q))
        : (c.cities.length > 0 || isYours(c)) &&
          (region === 'all' || (c.cities[0]?.continent ?? 'Exploratory') === region)
    )
    .map((country) => ({
      country,
      season: countrySeason(country.cities, month),
      cost: countryLowestCost(country.cities, currency, state.exchangeRates),
    }))
    .sort((a, b) => {
      if (sort === 'season') return SEASONS[a.season].rank - SEASONS[b.season].rank;
      if (sort === 'cost') return (a.cost?.monthly ?? Number.MAX_VALUE) - (b.cost?.monthly ?? Number.MAX_VALUE);
      return 0;
    });

  const sections = q
    ? [{ title: `Results (${visible.length})`, items: visible }]
    : [
        { title: 'Your countries', items: visible.filter((v) => isYours(v.country)) },
        { title: 'More to explore', items: visible.filter((v) => !isYours(v.country)) },
      ];

  return (
    <div className="space-y-5">
      <div className="space-y-3">
        <div className="relative">
          <Search className={`pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 ${MUTED}`} strokeWidth={1.5} />
          <input
            type="search"
            value={search}
            onChange={(e) => onChange({ search: e.target.value })}
            aria-label="Search countries and cities"
            placeholder="Search any country or city…"
            className="w-full we-input py-2.5 pl-9 pr-3 text-sm"
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          {!q && (
            <div role="group" aria-label="Region" className="flex flex-wrap gap-1.5">
              {REGIONS.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  aria-pressed={region === r.id}
                  onClick={() => onChange({ region: r.id })}
                  className={`px-3 py-1.5 text-xs font-medium ${region === r.id ? 'we-chip-sage font-semibold' : 'we-chip-neutral'}`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Month of travel"
              value={month}
              onChange={(e) => onChange({ month: Number(e.target.value) })}
              className="we-input px-3 py-1.5 text-xs"
            >
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i} value={i + 1}>
                  Season in {monthName(i + 1)}
                </option>
              ))}
            </select>
            <select
              aria-label="Sort countries"
              value={sort}
              onChange={(e) => onChange({ sort: e.target.value as SortKey })}
              className="we-input px-3 py-1.5 text-xs"
            >
              <option value="name">Sort: A to Z</option>
              <option value="season">Sort: Best season</option>
              <option value="cost">Sort: Lowest cost</option>
            </select>
          </div>
        </div>
      </div>

      {visible.length > 0 && (
        <p className={`text-[11px] ${MUTED}`}>
          Costs are for the cheapest researched city. Built-in costs, seasons and visa details are demonstration data:
          open a country to see which passport they cover, and check official sources.
        </p>
      )}

      {visible.length === 0 ? (
        <p className={`${CARD} p-8 text-center text-sm ${MUTED}`}>
          {q
            ? `No country or city matches “${search.trim()}”. To add a new city, open its country first.`
            : 'No countries in this region yet. Search for any country in the world to start one.'}
        </p>
      ) : (
        sections
          .filter((s) => s.items.length > 0)
          .map((s) => (
            <section key={s.title} className="space-y-2.5">
              <h2 className={HEADING}>{s.title}</h2>
              <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {s.items.map((v) => (
                  <CountryCard key={v.country.id} {...v} currency={currency} onSelect={onSelect} />
                ))}
              </ul>
            </section>
          ))
      )}
    </div>
  );
};

/** A photo of the country when a city has one, otherwise its country code. */
const CountryThumbnail: React.FC<{ country: CountryRecord }> = ({ country }) => {
  const [failed, setFailed] = useState(false);
  const photo = country.cities.find((d) => d.imageUrl)?.imageUrl;
  return photo && !failed ? (
    <img src={photo} alt="" onError={() => setFailed(true)} className="h-14 w-14 shrink-0 rounded-[12px] object-cover" />
  ) : (
    <span
      aria-hidden="true"
      className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[12px] bg-[#2F5D50]/10 font-mono text-sm font-semibold text-[#2F5D50] dark:bg-[#52947E]/15 dark:text-[#52947E]"
    >
      {countryCode(country.name) ?? country.name.slice(0, 2).toUpperCase()}
    </span>
  );
};

const visaFreeLabel = (cities: Destination[]) => {
  const days = countryImmigration(cities)?.immigration.visaFreeDays;
  return days === undefined ? 'Unknown' : days === 0 ? 'None' : `${days} days`;
};

const CountryCard: React.FC<{
  country: CountryRecord;
  season: CountrySeason;
  cost: { city: string; monthly: number } | null;
  currency: CurrencyCode;
  onSelect: (id: string) => void;
}> = ({ country: c, season, cost, currency, onSelect }) => {
  const { state, toggleSaveDestination } = useNomad();
  const savedCities = c.cities.filter((d) => state.savedDestinationIds.includes(d.id)).length;
  const inTrip = state.trips.some((t) => t.stays.some((s) => c.cities.some((d) => d.id === s.destinationId)));
  const activity = [
    inTrip && 'In a trip',
    savedCities > 0 && plural(savedCities, 'saved city', 'saved cities'),
    c.places.length > 0 && plural(c.places.length, 'saved place', 'saved places'),
    c.research.length > 0 && plural(c.research.length, 'research item', 'research items'),
    c.notes && 'Notes',
  ].filter(Boolean);

  return (
    <li className={`${CARD} relative flex flex-col p-4 hover:border-[#2F5D50]/50 dark:hover:border-[#52947E]/50`}>
      <div className="flex items-start gap-3">
        <CountryThumbnail country={c} />
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F2EB]">
            {/* The ::after layer makes the whole card open the country */}
            <button type="button" onClick={() => onSelect(c.id)} className="text-left after:absolute after:inset-0 after:rounded-[16px]">
              <span className="inline-flex items-center gap-2">
                <Flag country={c.name} /> {c.name}
              </span>
            </button>
          </h3>
          <p className={`mt-0.5 line-clamp-2 text-xs ${MUTED}`}>
            {c.cities.map((d) => d.city).join(', ') || 'No cities yet. Open to add one.'}
          </p>
        </div>
        <button
          type="button"
          aria-pressed={c.saved}
          aria-label={`Save ${c.name}`}
          onClick={() => toggleSaveDestination(c.id)}
          className={`relative z-10 -mr-1 -mt-1 rounded-[10px] p-2 hover:bg-[#EFECE6] dark:hover:bg-[#2A2723] ${c.saved ? SAGE : MUTED}`}
        >
          <Bookmark className={`h-4 w-4 ${c.saved ? 'fill-current' : ''}`} strokeWidth={1.5} />
        </button>
      </div>

      {c.cities.length > 0 && (
        <div className="mt-auto flex flex-wrap items-end justify-between gap-2 pt-3">
          <dl className="flex gap-5 text-xs">
            <div>
              <dt className={MUTED}>From</dt>
              <dd className={FACT}>{cost ? `~${formatMoney(cost.monthly, currency)}/mo` : 'Unknown'}</dd>
            </div>
            <div>
              <dt className={MUTED}>Visa-free</dt>
              <dd className={FACT}>{visaFreeLabel(c.cities)}</dd>
            </div>
          </dl>
          <SemanticLabel tone={SEASONS[season].tone}>{SEASONS[season].label}</SemanticLabel>
        </div>
      )}
      {activity.length > 0 && (
        <p className={`mt-3 border-t border-[#E2DDD5] pt-2.5 text-xs font-medium dark:border-[#332F2A] ${SAGE}`}>
          {activity.join(' · ')}
        </p>
      )}
    </li>
  );
};

interface CountryPageProps extends Pick<CountriesPanelProps, 'onOpenDestination' | 'onSavePlace'> {
  country: CountryRecord;
  month: number;
  onBack: () => void;
}

const CountryPage: React.FC<CountryPageProps> = ({ country, month, onBack, onOpenDestination, onSavePlace }) => {
  const { state, toggleSaveDestination, setDestinationNote, deleteCustomDestination, updateDeviceRecords } = useNomad();
  const [planningId, setPlanningId] = useState<string | null>(null);
  const been = useMemo(
    () => buildBeenList(state.visitedPlaces, state.trips, todayISO()).some((c) => c.id === country.id),
    [state.visitedPlaces, state.trips, country.id]
  );
  const adviceUrl = travelAdviceUrl(country.name);
  const planning = country.cities.find((d) => d.id === planningId);
  const [draftNotes, setDraftNotes] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null); // the city name to start the form with
  const [locatingId, setLocatingId] = useState<string | null>(null);
  const [comparing, setComparing] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const unit = useTemperatureUnit();
  const weather = useWeather(country.cities);

  const visa = countryImmigration(country.cities);
  const currency = state.preferences.preferredCurrency;
  const cost = countryLowestCost(country.cities, currency, state.exchangeRates);
  const season = SEASONS[countrySeason(country.cities, month)];
  const photoCity = photoFailed ? undefined : country.cities.find((d) => d.imageUrl);
  const located = country.cities.filter(hasWeatherCoordinates);
  const isSaved = (d: Destination) => state.savedDestinationIds.includes(d.id);
  const cities = [...country.cities].sort((a, b) => Number(isSaved(b)) - Number(isSaved(a)));

  const inUse = (destinationId: string) =>
    state.trips.some((t) => t.stays.some((s) => s.destinationId === destinationId)) ||
    state.lifestylePlans.some((p) => p.destinationId === destinationId);

  const cityless = country.places.filter((p) => !country.cities.some((d) => placeIsInCity(p, d)));
  const unlistedCities = [...new Set(cityless.map((p) => p.city.trim()).filter(Boolean))];

  const placeList = (places: typeof country.places) => (
    <ul className="mt-2 flex flex-wrap gap-1.5">
      {places.map((p) => (
        <li
          key={p.id}
          className="rounded-md bg-[#EFECE6] px-2 py-1 text-xs text-[#1C1917] dark:bg-[#2A2723] dark:text-[#F5F2EB]"
        >
          {p.name} <span className="text-[#57534E] dark:text-[#A8A29E]">· {p.customCategoryLabel || PLACE_CATEGORY_META[p.category].label}</span>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="space-y-5">
      <button
        type="button"
        onClick={onBack}
        className={`inline-flex items-center gap-1.5 text-xs font-semibold hover:underline ${SAGE}`}
      >
        <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} /> All countries
      </button>

      <header className={`${CARD} overflow-hidden`}>
        {photoCity && (
          <img
            src={photoCity.imageUrl}
            alt={`${photoCity.city}, ${country.name}`}
            onError={() => setPhotoFailed(true)}
            className="h-36 w-full object-cover sm:h-48"
          />
        )}
        <div className="space-y-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-2xl font-bold text-[#1C1917] dark:text-[#F5F2EB]">
              <span className="inline-flex items-center gap-3">
                <Flag country={country.name} className="h-6 w-9" /> {country.name}
              </span>
            </h2>
            <div className="flex flex-wrap gap-2">
            {been ? (
              <span className="we-chip-sage inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold">
                <Check className="h-3.5 w-3.5" strokeWidth={1.5} /> Been here
              </span>
            ) : (
              <button
                type="button"
                onClick={() =>
                  updateDeviceRecords((r) => ({
                    visitedPlaces: [...r.visitedPlaces, { id: `been-${crypto.randomUUID()}`, country: country.name, city: '' }],
                  }))
                }
                className="we-btn-secondary px-3 py-2 text-xs font-semibold"
              >
                I’ve been here
              </button>
            )}
            <button
              type="button"
              aria-pressed={country.saved}
              onClick={() => toggleSaveDestination(country.id)}
              className={`inline-flex items-center gap-1.5 rounded-[10px] px-3 py-2 text-xs font-semibold ${
                country.saved ? 'bg-[#2F5D50] text-white hover:bg-[#2F5D50]/90' : 'we-btn-secondary'
              }`}
            >
              <Bookmark className="h-3.5 w-3.5" strokeWidth={1.5} />
              {country.saved ? 'Saved country' : 'Save country'}
            </button>
            </div>
          </div>
          {country.cities.length > 0 && (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs sm:grid-cols-4">
              <div>
                <dt className={MUTED}>Season in {monthName(month)}</dt>
                <dd className="mt-1">
                  <SemanticLabel tone={season.tone}>{season.label}</SemanticLabel>
                </dd>
              </div>
              <div>
                <dt className={MUTED}>Living costs from</dt>
                <dd className={FACT}>{cost ? `~${formatMoney(cost.monthly, currency)}/mo` : 'Unknown'}</dd>
                {cost && <dd className={`text-[11px] ${MUTED}`}>{cost.city}</dd>}
              </div>
              <div>
                <dt className={MUTED}>Visa-free stay</dt>
                <dd className={FACT}>{visaFreeLabel(country.cities)}</dd>
                {visa?.immigration.confidence === 'demonstration' && (
                  <dd className="text-[11px] text-[#B45309] dark:text-[#F59E0B]">Demo, verify first</dd>
                )}
              </div>
              <div>
                <dt className={MUTED}>In your planner</dt>
                <dd className={FACT}>{plural(country.places.length, 'saved place', 'saved places')}</dd>
              </div>
            </dl>
          )}
        </div>
      </header>

      <nav aria-label={`${country.name} sections`} className="flex gap-1.5 overflow-x-auto lg:hidden">
        {[
          ['cities', 'Cities'],
          ['research', 'Research'],
          ['money', 'Money'],
          ['visa', 'Visa'],
          ['notes', 'Notes'],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => document.getElementById(`country-section-${id}`)?.scrollIntoView()}
            className="we-chip-neutral shrink-0 px-3 py-1.5 text-xs font-medium"
          >
            {label}
          </button>
        ))}
      </nav>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <section id="country-section-cities" className="scroll-mt-20 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className={HEADING}>Cities and areas ({country.cities.length})</h3>
              <div className="flex flex-wrap gap-2">
                {located.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setComparing(true)}
                    className="we-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs"
                  >
                    <CloudSun className="h-3.5 w-3.5" strokeWidth={1.5} />
                    7-day forecast
                  </button>
                )}
                {adding === null && (
                  <button type="button" onClick={() => setAdding('')} className={`${PRIMARY} inline-flex items-center gap-1.5`}>
                    <Plus className="h-3.5 w-3.5" strokeWidth={1.5} /> Add city or area
                  </button>
                )}
              </div>
            </div>

            {adding !== null && (
              <AddCityForm key={adding} country={country} initialCity={adding} onClose={() => setAdding(null)} />
            )}

            {country.cities.length === 0 && adding === null && (
              <p className={`${CARD} p-6 text-center text-sm text-[#57534E] dark:text-[#A8A29E]`}>
                Nothing here yet. Add a city, island or area to start researching it.
              </p>
            )}

            <ul className="space-y-3">
              {cities.map((d) => {
                const places = country.places.filter((p) => placeIsInCity(p, d));
                const monthly = estimateMonthlyCost(d, currency, state.exchangeRates);
                const citySeason = SEASONS[countrySeason([d], month)];
                return (
                  <li key={d.id} className={`${CARD} space-y-3 p-4`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h4 className="font-display text-sm font-bold text-[#1C1917] dark:text-[#F5F2EB]">
                          <button
                            type="button"
                            onClick={() => onOpenDestination(d.id)}
                            className="inline-flex items-center gap-1 text-left hover:underline"
                          >
                            {d.city}
                            <ChevronRight className={`h-4 w-4 ${MUTED}`} strokeWidth={1.5} />
                          </button>
                        </h4>
                        <p className={`mt-0.5 line-clamp-2 text-xs ${MUTED}`}>{d.personalNotes || d.summary}</p>
                      </div>
                      <div className="flex shrink-0 items-center">
                        {!isBuiltInDestination(d.id) && !inUse(d.id) && (
                          <button
                            type="button"
                            aria-label={`Remove ${d.city}`}
                            onClick={() => {
                              if (window.confirm(`Remove ${d.city} and its research notes? Saved places there are kept.`)) {
                                deleteCustomDestination(d.id);
                              }
                            }}
                            className="rounded p-1 text-[#57534E] hover:text-[#B91C1C]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          aria-pressed={isSaved(d)}
                          aria-label={`Save ${d.city}`}
                          onClick={() => toggleSaveDestination(d.id)}
                          className={`-mr-1 -mt-1 rounded-[10px] p-2 hover:bg-[#EFECE6] dark:hover:bg-[#2A2723] ${isSaved(d) ? SAGE : MUTED}`}
                        >
                          <Bookmark className={`h-4 w-4 ${isSaved(d) ? 'fill-current' : ''}`} strokeWidth={1.5} />
                        </button>
                      </div>
                    </div>
                    <CityWeather city={d} entry={weather.data[d.id]} unit={unit} now={weather.now} loading={weather.loading} />
                    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs ${MUTED}`}>
                      <SemanticLabel tone={citySeason.tone}>
                        {citySeason.label} ({monthName(month).slice(0, 3)})
                      </SemanticLabel>
                      <span>
                        {monthly !== undefined ? (
                          <span className="font-mono tabular-nums">~{formatMoney(monthly, currency)}/mo</span>
                        ) : (
                          'Cost unknown'
                        )}
                      </span>
                    </div>
                    {places.length > 0 && placeList(places)}
                    <div className="border-t border-[#E2DDD5] pt-3 dark:border-[#332F2A]">
                      <button
                        type="button"
                        onClick={() => onSavePlace(d.city, d.country)}
                        className={`inline-flex items-center gap-1 text-xs font-semibold hover:underline ${SAGE}`}
                      >
                        <MapPin className="h-3.5 w-3.5" strokeWidth={1.5} /> Save a place here
                      </button>
                      <button
                        type="button"
                        onClick={() => setPlanningId(d.id)}
                        className={`ml-4 inline-flex items-center gap-1 text-xs font-semibold hover:underline ${SAGE}`}
                      >
                        <CalendarPlus className="h-3.5 w-3.5" strokeWidth={1.5} /> Plan a stay
                      </button>
                      {!isBuiltInDestination(d.id) &&
                        (locatingId === d.id ? (
                          <CityLocationForm country={country} city={d} onClose={() => setLocatingId(null)} />
                        ) : (
                          <button
                            type="button"
                            onClick={() => setLocatingId(d.id)}
                            className="ml-4 text-xs font-semibold text-[#2F5D50] hover:underline dark:text-[#52947E]"
                          >
                            {hasWeatherCoordinates(d) ? 'Change map location' : 'Set map location'}
                          </button>
                        ))}
                    </div>
                  </li>
                );
              })}
            </ul>
            {located.length > 0 && <WeatherAttribution />}
          </section>

          <section id="country-section-research" className="scroll-mt-20 space-y-3">
            <h3 className={HEADING}>Research ({country.research.length})</h3>
            <AddResearch country={country.name} />
            <ResearchList items={country.research} />
          </section>

          {cityless.length > 0 && (
            <section className={`${CARD} p-4`}>
              <h3 className={HEADING}>Saved places elsewhere in {country.name}</h3>
              {placeList(cityless)}
              <div className="mt-3 flex flex-wrap gap-2">
                {unlistedCities.map((city) => (
                  <button
                    key={city}
                    type="button"
                    onClick={() => setAdding(city)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#2F5D50] hover:underline dark:text-[#52947E]"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add {city} as a city
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>

        <aside aria-label="Practical details" className="min-w-0 space-y-4">
          <div id="country-section-money" className="scroll-mt-20">
            <CountryMoney country={country} />
          </div>

          <section id="country-section-visa" className={`${CARD} scroll-mt-20 space-y-2 p-4 text-xs ${MUTED}`}>
            <h3 className={HEADING}>Visa and remote work</h3>
            {!visa || visa.immigration.confidence === 'awaiting_research' ? (
              <p>Not yet researched. Check the official government website before relying on anything.</p>
            ) : (
              <>
                <div className="flex flex-wrap gap-2">
                  <SemanticLabel tone={visa.immigration.confidence === 'demonstration' ? 'amber' : 'teal'}>
                    {visa.immigration.confidence === 'demonstration'
                      ? 'Demo — verify'
                      : `Checked ${visa.immigration.lastVerifiedDate ?? 'date unknown'}`}
                  </SemanticLabel>
                  <SemanticLabel tone={remoteWorkPermissionMeta(visa.immigration.remoteWorkingPermission).tone}>
                    Remote work: {remoteWorkPermissionMeta(visa.immigration.remoteWorkingPermission).label}
                  </SemanticLabel>
                </div>
                <p>
                  <strong>Visa-free stay:</strong>{' '}
                  {visa.immigration.visaFreeDays !== undefined ? `${visa.immigration.visaFreeDays} days` : 'Unknown'}
                  {' · '}
                  <strong>Nomad visa:</strong>{' '}
                  {visa.immigration.digitalNomadVisaAvailable === 'unknown'
                    ? 'Unknown'
                    : visa.immigration.digitalNomadVisaAvailable
                      ? visa.immigration.digitalNomadVisaName || 'Available'
                      : 'None'}
                </p>
                <p>{visa.immigration.touristVisaNotes}</p>
                <p className="text-[#57534E] dark:text-[#A8A29E]">
                  For {visa.immigration.passportScope}. Taken from the {visa.city} record.{' '}
                  {visa.immigration.officialSourceUrl && (
                    <a
                      href={visa.immigration.officialSourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-[#2F5D50] underline dark:text-[#52947E]"
                    >
                      {visa.immigration.officialSourceLabel || 'Official source'}
                    </a>
                  )}
                </p>
                {visa.conflicting && (
                  <p className="flex items-start gap-1.5 text-[#B45309] dark:text-[#F59E0B]">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    Cities in this country have different visa details recorded. Check which is right.
                  </p>
                )}
              </>
            )}
            {adviceUrl && (
              <p>
                <a href={adviceUrl} target="_blank" rel="noopener noreferrer" className={`font-semibold underline ${SAGE}`}>
                  UK government travel advice
                </a>{' '}
                covers entry rules, safety and health.
              </p>
            )}
          </section>

          <section id="country-section-people" className="scroll-mt-20 space-y-3">
            <h3 className={HEADING}>People you know here</h3>
            <ContactsPanel country={country.name} />
          </section>

          <section id="country-section-notes" className={`${CARD} scroll-mt-20 p-4`}>
            <label className={HEADING}>
              Country notes
              <textarea
                rows={6}
                maxLength={10000}
                value={draftNotes ?? country.notes}
                onChange={(e) => setDraftNotes(e.target.value)}
                onBlur={() => {
                  if (draftNotes !== null && draftNotes !== country.notes) setDestinationNote(country.id, draftNotes);
                  setDraftNotes(null);
                }}
                placeholder={`Why ${country.name}? Useful links, best regions, visa ideas, costs…`}
                className={FIELD}
              />
            </label>
          </section>
        </aside>
      </div>

      {planning && (
        <PlanStayModal
          destination={planning}
          places={country.places.filter((p) => placeIsInCity(p, planning))}
          onClose={() => setPlanningId(null)}
        />
      )}
      {comparing && (
        <WeatherComparePanel initialIds={located.map((d) => d.id)} onClose={() => setComparing(false)} />
      )}
    </div>
  );
};

/** Centres the pin map on somewhere already located in the country. */
const mapCenterFor = (country: CountryRecord) => country.cities.find(hasWeatherCoordinates);

const CityLocationForm: React.FC<{ country: CountryRecord; city: Destination; onClose: () => void }> = ({
  country,
  city,
  onClose,
}) => {
  const { state, importCustomDestinations } = useNomad();
  const [location, setLocation] = useState<CityLocation | null>(
    hasWeatherCoordinates(city) ? { lat: city.lat, lng: city.lng, timeZone: null } : null
  );
  const save = () => {
    // The stored record, because `city` also carries notes that are kept separately
    const stored = state.customDestinations.find((d) => d.id === city.id);
    if (stored && location) {
      const { lat, lng } = location;
      importCustomDestinations([{ ...stored, lat, lng, updatedAt: new Date().toISOString() }]);
    }
    onClose();
  };
  return (
    <div className="mt-3 space-y-3 border-t border-[#E2DDD5] pt-3 dark:border-[#332F2A]">
      <CityLocationPicker
        city={city.city}
        countryCode={countryCode(country.name)}
        mapCenter={mapCenterFor(country)}
        value={location}
        onChange={setLocation}
      />
      <div className="flex gap-2">
        <button type="button" onClick={save} disabled={!location} className={`${PRIMARY} disabled:opacity-60`}>
          Save location
        </button>
        <button type="button" onClick={onClose} className="we-btn-secondary px-3.5 py-2 text-xs font-semibold">
          Cancel
        </button>
      </div>
    </div>
  );
};

const AddCityForm: React.FC<{ country: CountryRecord; initialCity: string; onClose: () => void }> = ({
  country,
  initialCity,
  onClose,
}) => {
  const { allDestinations, importCustomDestinations } = useNomad();
  const [city, setCity] = useState(initialCity);
  const [timeZone, setTimeZone] = useState(shared(country.cities.map((d) => d.timeZone)));
  const [localCurrency, setLocalCurrency] = useState(shared(country.cities.map((d) => d.localCurrency)));
  const [location, setLocation] = useState<CityLocation | null>(null);
  const [summary, setSummary] = useState('');
  const [error, setError] = useState('');

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!city.trim()) return setError('Enter a name.');
    try {
      importCustomDestinations([
        createDestination(
          { city, country: country.name, timeZone, localCurrency: localCurrency as CurrencyCode, lat: location?.lat, lng: location?.lng, summary },
          allDestinations
        ),
      ]);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <form onSubmit={submit} className={`${CARD} space-y-3 p-4`}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label className={LABEL}>
          City, island or area
          <input required autoFocus maxLength={120} value={city} onChange={(e) => { setCity(e.target.value); setLocation(null); }} className={FIELD} />
        </label>
        <label className={LABEL}>
          Time zone
          <select required value={timeZone} onChange={(e) => setTimeZone(e.target.value)} className={FIELD}>
            <option value="">Choose…</option>
            {[...new Set([...TIME_ZONES, ...(timeZone ? [timeZone] : [])])].map((z) => (
              <option key={z}>{z}</option>
            ))}
          </select>
        </label>
        <label className={LABEL}>
          Currency you’ll use there
          <select required value={localCurrency} onChange={(e) => setLocalCurrency(e.target.value)} className={FIELD}>
            <option value="">Choose…</option>
            {Object.keys(CURRENCY_SYMBOLS).map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
      </div>
      <CityLocationPicker
        city={city}
        countryCode={countryCode(country.name)}
        mapCenter={mapCenterFor(country)}
        value={location}
        onChange={(next) => {
          setLocation(next);
          if (next?.timeZone) setTimeZone(next.timeZone);
        }}
      />
      <label className={LABEL}>
        Why are you interested? (optional)
        <textarea rows={2} maxLength={2000} value={summary} onChange={(e) => setSummary(e.target.value)} className={FIELD} />
      </label>
      {error && (
        <p role="alert" className="text-xs text-[#B91C1C] dark:text-[#EF4444]">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" className={PRIMARY}>
          Add to {country.name}
        </button>
        <button
          type="button"
          onClick={onClose}
          className="we-btn-secondary px-3.5 py-2 text-xs font-semibold"
        >
          Cancel
        </button>
      </div>
    </form>
  );
};
