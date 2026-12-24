import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeft, Bookmark, ChevronRight, MapPin, Plus, Search, Trash2 } from 'lucide-react';
import { useNomad } from '../../context/NomadContext';
import type { CurrencyCode, Destination } from '../../types/nomad';
import { CURRENCY_SYMBOLS } from '../../utils/budgetEngine';
import {
  buildCountries,
  countryCode,
  countryImmigration,
  createDestination,
  isBuiltInDestination,
  placeIsInCity,
  type CountryRecord,
} from '../../utils/countries';
import { hasWeatherCoordinates } from '../../services/weatherService';
import { CityLocationPicker, type CityLocation } from '../shared/CityLocationPicker';
import { CountryPlanning } from './CountryPlanning';
import { AddResearch, ResearchList } from './ResearchPanel';
import { PLACE_CATEGORY_META, remoteWorkPermissionMeta, SemanticLabel } from '../shared/StatusText';

const CARD = 'we-card';
const FIELD =
  'mt-1 w-full we-input px-3 py-2 text-sm font-normal';
const LABEL = 'block text-xs font-semibold text-[#1C1917] dark:text-[#F5F2EB]';
const HEADING = 'text-sm font-bold text-[#1C1917] dark:text-white';
const PRIMARY = 'we-btn-primary px-3.5 py-2 text-xs';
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

export const CountriesPanel: React.FC<CountriesPanelProps> = ({ selectedId, onSelect, ...actions }) => {
  const { state, allDestinations } = useNomad();
  const { savedPlaces, savedDestinationIds, destinationNotes, researchItems } = state;
  const countries = useMemo(
    () => buildCountries({ savedPlaces, savedDestinationIds, destinationNotes, researchItems }, allDestinations),
    [savedPlaces, savedDestinationIds, destinationNotes, researchItems, allDestinations]
  );
  const selected = countries.find((c) => c.id === selectedId);

  useEffect(() => {
    if (selectedId) window.scrollTo({ top: 0 });
  }, [selectedId]);

  return selected ? (
    <CountryPage key={selected.id} country={selected} onBack={() => onSelect(null)} {...actions} />
  ) : (
    <CountryList countries={countries} onSelect={onSelect} />
  );
};

const CountryList: React.FC<{ countries: CountryRecord[]; onSelect: (id: string) => void }> = ({
  countries,
  onSelect,
}) => {
  const [search, setSearch] = useState('');
  const q = search.trim().toLowerCase();
  const hasContent = (c: CountryRecord) =>
    c.saved || c.notes || c.cities.length > 0 || c.places.length > 0 || c.research.length > 0;
  // Searching covers the whole world; otherwise only countries with something in them are listed.
  const visible = countries
    .filter((c) =>
      q
        ? c.name.toLowerCase().includes(q) || c.cities.some((d) => d.city.toLowerCase().includes(q))
        : hasContent(c)
    )
    .sort((a, b) => Number(b.saved) - Number(a.saved));

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#57534E]" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search countries and cities"
          placeholder="Search any country in the world, or a city in your library…"
          className="w-full we-input py-2.5 pl-9 pr-3 text-sm"
        />
      </div>

      {visible.length === 0 ? (
        <p className={`${CARD} p-8 text-center text-sm text-[#57534E] dark:text-[#A8A29E]`}>
          No country or city matches “{search}”. To add a new city, open its country first.
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => onSelect(c.id)}
                className={`${CARD} flex h-full w-full items-center justify-between gap-3 p-4 text-left transition-colors hover:border-[#2F5D50]/50`}
              >
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 text-sm font-bold text-[#1C1917] dark:text-white">
                    {c.name}
                    {c.saved && <Bookmark aria-label="Saved" className="h-3.5 w-3.5 fill-[#2F5D50] text-[#2F5D50]" />}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-[#57534E] dark:text-[#A8A29E]">
                    {c.cities.map((d) => d.city).join(', ') || 'No cities yet'}
                  </span>
                  <span className="mt-1.5 block text-xs text-[#57534E] dark:text-[#A8A29E]">
                    {plural(c.cities.length, 'city', 'cities')} · {plural(c.places.length, 'saved place', 'saved places')}
                    {c.research.length > 0 && ` · ${plural(c.research.length, 'research item', 'research items')}`}
                    {c.notes && ' · Has notes'}
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#57534E]" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

interface CountryPageProps extends Pick<CountriesPanelProps, 'onOpenDestination' | 'onSavePlace'> {
  country: CountryRecord;
  onBack: () => void;
}

const CountryPage: React.FC<CountryPageProps> = ({ country, onBack, onOpenDestination, onSavePlace }) => {
  const { state, toggleSaveDestination, setDestinationNote, deleteCustomDestination } = useNomad();
  const [draftNotes, setDraftNotes] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null); // the city name to start the form with
  const [locatingId, setLocatingId] = useState<string | null>(null);
  const visa = countryImmigration(country.cities);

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
    <div className="space-y-4">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2F5D50] hover:underline dark:text-[#52947E]"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> All countries
      </button>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-2xl font-bold text-[#1C1917] dark:text-white">{country.name}</h2>
        <button
          type="button"
          aria-pressed={country.saved}
          onClick={() => toggleSaveDestination(country.id)}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold ${
            country.saved
              ? 'bg-[#2F5D50] text-white hover:bg-[#2F5D50]/90'
              : 'border border-[#E2DDD5] text-[#1C1917] hover:bg-[#EFECE6] dark:border-[#332F2A] dark:text-[#F5F2EB] dark:hover:bg-[#2A2723]'
          }`}
        >
          <Bookmark className="h-3.5 w-3.5" />
          {country.saved ? 'Saved country' : 'Save country'}
        </button>
      </div>

      <CountryPlanning country={country} onOpenDestination={onOpenDestination} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className={`${CARD} p-4`}>
          <label className={HEADING}>
            Country notes
            <textarea
              rows={7}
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

        <section className={`${CARD} space-y-2 p-4 text-xs text-[#57534E] dark:text-[#A8A29E]`}>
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
        </section>
      </div>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className={HEADING}>Cities and areas ({country.cities.length})</h3>
          {adding === null && (
            <button type="button" onClick={() => setAdding('')} className={`${PRIMARY} inline-flex items-center gap-1.5`}>
              <Plus className="h-3.5 w-3.5" /> Add city or area
            </button>
          )}
        </div>

        {adding !== null && (
          <AddCityForm key={adding} country={country} initialCity={adding} onClose={() => setAdding(null)} />
        )}

        {country.cities.length === 0 && adding === null && (
          <p className={`${CARD} p-6 text-center text-sm text-[#57534E] dark:text-[#A8A29E]`}>
            Nothing here yet. Add a city, island or area to start researching it.
          </p>
        )}

        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {country.cities.map((d) => {
            const places = country.places.filter((p) => placeIsInCity(p, d));
            return (
              <li key={d.id} className={`${CARD} p-4`}>
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenDestination(d.id)}
                    className="flex items-center gap-1 text-left text-sm font-bold text-[#1C1917] hover:underline dark:text-white"
                  >
                    {d.city}
                    {state.savedDestinationIds.includes(d.id) && (
                      <Bookmark aria-label="Saved" className="h-3.5 w-3.5 fill-[#2F5D50] text-[#2F5D50]" />
                    )}
                    <ChevronRight className="h-4 w-4 text-[#57534E]" />
                  </button>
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
                </div>
                <p className="mt-1 line-clamp-2 text-xs text-[#57534E] dark:text-[#A8A29E]">{d.personalNotes || d.summary}</p>
                {places.length > 0 && placeList(places)}
                <button
                  type="button"
                  onClick={() => onSavePlace(d.city, d.country)}
                  className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[#2F5D50] hover:underline dark:text-[#52947E]"
                >
                  <MapPin className="h-3.5 w-3.5" /> Save a place here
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
              </li>
            );
          })}
        </ul>
      </section>

      <section className="space-y-3">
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
