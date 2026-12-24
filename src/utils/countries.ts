import { ALL_INITIAL_DESTINATIONS } from '../data/destinations';
import { parseDestinationResearchImport } from '../services/storageAdapter';
import { estimateMonthlyCost } from './destinationScoring';
import type { ConfidenceLevel, CurrencyCode, Destination, ExchangeRatesConfig, NomadAppState, ResearchItem, SavedPlace } from '../types/nomad';

const ISO_CODES =
  'AD AE AF AG AL AM AO AR AT AU AZ BA BB BD BE BF BG BH BI BJ BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV CY CZ DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FM FR GA GB GD GE GF GH GM GN GQ GR GT GW GY HK HN HR HT HU ID IE IL IN IQ IR IS IT JM JO JP KE KG KH KI KM KN KP KR KW KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MH MK ML MM MN MO MR MT MU MV MW MX MY MZ NA NE NG NI NL NO NP NR NZ OM PA PE PF PG PH PK PL PR PS PT PW PY QA RO RS RU RW SA SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SY SZ TD TG TH TJ TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VN VU WS XK YE ZA ZM ZW'.split(' ');

const regionNames = new Intl.DisplayNames(['en-GB'], { type: 'region' });
const WORLD_COUNTRIES = ISO_CODES.map((code) => regionNames.of(code) ?? code);

/** Every country in the world, A to Z. */
export const COUNTRY_NAMES = [...WORLD_COUNTRIES].sort((a, b) => a.localeCompare(b));

export const countryNameFromCode = (iso2: string): string => regionNames.of(iso2) ?? iso2;

const CONFIDENCE_ORDER: ConfidenceLevel[] = ['high', 'medium', 'low', 'demonstration', 'awaiting_research'];

export interface CountryRecord {
  /** Also the key for the country's saved flag and notes, which are stored alongside those of cities. */
  id: string;
  name: string;
  cities: Destination[];
  places: SavedPlace[];
  research: ResearchItem[];
  saved: boolean;
  notes: string;
}

const COUNTRY_ID_PREFIX = 'country-';

export const isCountryId = (id: string) => id.startsWith(COUNTRY_ID_PREFIX);

export function countryId(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 100);
  return COUNTRY_ID_PREFIX + slug;
}

/** Every country in the world, plus any other country name already used in the planner, A to Z. */
export function buildCountries(
  state: Pick<NomadAppState, 'savedPlaces' | 'savedDestinationIds' | 'destinationNotes' | 'researchItems'>,
  destinations: Destination[]
): CountryRecord[] {
  const byId = new Map<string, CountryRecord>();
  const get = (rawName: string) => {
    const name = rawName.trim();
    const id = countryId(name);
    let record = byId.get(id);
    if (!record) {
      record = {
        id,
        name,
        cities: [],
        places: [],
        research: [],
        saved: state.savedDestinationIds.includes(id),
        notes: state.destinationNotes[id] ?? '',
      };
      byId.set(id, record);
    }
    return record;
  };
  WORLD_COUNTRIES.forEach(get);
  for (const d of destinations) get(d.country).cities.push(d);
  for (const p of state.savedPlaces) if (p.country.trim()) get(p.country).places.push(p);
  for (const r of state.researchItems) if (r.country.trim()) get(r.country).research.push(r);
  for (const c of byId.values()) c.cities.sort((a, b) => a.city.localeCompare(b.city));
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** The best-supported immigration record in a country, and whether its cities disagree. */
export function countryImmigration(cities: Destination[]) {
  const best = [...cities].sort(
    (a, b) =>
      CONFIDENCE_ORDER.indexOf(a.immigration.confidence) - CONFIDENCE_ORDER.indexOf(b.immigration.confidence) ||
      // Between equals, prefer a record that states the stay length
      Number(a.immigration.visaFreeDays === undefined) - Number(b.immigration.visaFreeDays === undefined)
  )[0];
  if (!best) return null;
  // Missing details are not a disagreement, so only recorded values are compared.
  const visaFreeDays = new Set(cities.map((d) => d.immigration.visaFreeDays).filter((n) => n !== undefined));
  const remoteWork = new Set(
    cities.map((d) => d.immigration.remoteWorkingPermission).filter((p) => p !== 'not_researched')
  );
  return { city: best.city, immigration: best.immigration, conflicting: visaFreeDays.size > 1 || remoteWork.size > 1 };
}

export type CountrySeason = 'recommended' | 'good' | 'varies' | 'less_favourable' | 'unknown';

/** A country's season in one month. Any poor city makes it "varies", so good ones never hide it. */
export function countrySeason(cities: Pick<Destination, 'monthlyClimate'>[], month: number): CountrySeason {
  const statuses = new Set(
    cities.map((d) => d.monthlyClimate.find((m) => m.month === month)?.status ?? 'unknown')
  );
  statuses.delete('unknown');
  if (statuses.size === 0) return 'unknown';
  if (statuses.has('less_favourable')) return statuses.size === 1 ? 'less_favourable' : 'varies';
  return statuses.has('good') ? 'good' : 'recommended';
}

/** The cheapest researched city in a country. */
export function countryLowestCost(
  cities: Destination[],
  currency: CurrencyCode,
  rates: ExchangeRatesConfig
): { city: string; monthly: number } | null {
  return cities
    .flatMap((d) => {
      const monthly = estimateMonthlyCost(d, currency, rates);
      return monthly === undefined ? [] : [{ city: d.city, monthly }];
    })
    .reduce<{ city: string; monthly: number } | null>((low, c) => (low && low.monthly <= c.monthly ? low : c), null);
}

/** Real currencies the planner cannot convert; cities there are recorded in US or Singapore dollars. */
const UNSUPPORTED_CURRENCIES: Record<string, string> = {
  'country-bolivia': 'boliviano (BOB)',
  'country-brunei': 'Brunei dollar (BND)',
  'country-guyana': 'Guyanese dollar (GYD)',
  'country-paraguay': 'guaraní (PYG)',
  'country-suriname': 'Surinamese dollar (SRD)',
};

/** Currencies recorded for a country's cities, plus the riel, used alongside US dollars in Cambodia. */
export function countryCurrencies({ id, cities }: Pick<CountryRecord, 'id' | 'cities'>): {
  currencies: CurrencyCode[];
  unsupported: string | null;
} {
  const currencies = new Set(cities.map((d) => d.localCurrency));
  if (id === 'country-cambodia') currencies.add('KHR');
  return { currencies: [...currencies], unsupported: UNSUPPORTED_CURRENCIES[id] ?? null };
}

const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export const isBuiltInDestination = (id: string) => ALL_INITIAL_DESTINATIONS.some((d) => d.id === id);

/** A place belongs to a city by link or by name. */
export const placeIsInCity = (place: SavedPlace, city: Destination) =>
  place.destinationId === city.id || sameText(place.city, city.city);

/** ISO 3166-1 code for a country name, when it is one the app knows. */
export function countryCode(name: string): string | undefined {
  const index = WORLD_COUNTRIES.findIndex((n) => countryId(n) === countryId(name));
  return index >= 0 ? ISO_CODES[index] : undefined;
}

export interface NewDestinationInput {
  city: string;
  country: string;
  timeZone: string;
  localCurrency: CurrencyCode;
  lat?: number;
  lng?: number;
  summary?: string;
}

/** A blank city record. Only visa rules are filled in, from the country's other cities. */
export function createDestination(input: NewDestinationInput, existing: Destination[]): Destination {
  const siblings = existing.filter((d) => countryId(d.country) === countryId(input.country));
  if (siblings.some((d) => sameText(d.city, input.city))) {
    throw new Error(`${input.city.trim()} is already in ${input.country}.`);
  }
  const slug = countryId(input.city).slice(COUNTRY_ID_PREFIX.length) || 'city';
  const [created] = parseDestinationResearchImport(
    JSON.stringify([
      {
        ...input,
        id: `${slug.slice(0, 80)}-${crypto.randomUUID().slice(0, 8)}`,
        city: input.city.trim(),
        country: siblings[0]?.country ?? input.country.trim(),
        continent: siblings[0]?.continent ?? 'Exploratory',
        summary: input.summary?.trim() || 'Not yet researched.',
        languages: siblings[0]?.languages,
        immigration: countryImmigration(siblings)?.immigration,
      },
    ]),
    'json'
  );
  return created;
}
