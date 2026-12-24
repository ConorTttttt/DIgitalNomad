import JSZip from 'jszip';
import type {
  BookingProviderName,
  PlaceCategory,
  PlaceCollection,
  SavedPlace,
} from '../types/nomad';
import {
  findPotentialDuplicates,
  hasValidCoordinates,
  isSafeHttpUrl,
  parseExternalLink,
} from './linkParser';
import { buildGoogleMapsPlaceUrl } from '../services/accommodationProviders';

export const MAX_GOOGLE_MAPS_SHORTLIST_PLACE_IDS = 20;
const MAX_DIRECTIONS_STOPS_PER_URL = 10; // origin + up to 8 waypoints + destination

export type ImportItemAction = 'import' | 'attach_link' | 'skip';

export interface TakeoutImportItem {
  id: string;
  name: string;
  notes: string;
  originalUrl?: string;
  platform: BookingProviderName;
  category: PlaceCategory;
  city: string;
  country: string;
  neighbourhood?: string;
  address?: string;
  lat?: number;
  lng?: number;
  googlePlaceId?: string;
  tags: string[];
  sourceFormat: 'google_takeout_json' | 'google_takeout_csv' | 'google_my_maps_kml' | 'google_my_maps_csv' | 'geojson';
  sourceLabel: string;
  suggestedCollectionName?: string;
  suggestedCollectionNames?: string[];
  isDuplicate: boolean;
  duplicateWithinBatch?: boolean;
  duplicatePlaceId?: string;
  duplicatePlaceName?: string;
  duplicateHasSameUrl?: boolean;
  action: ImportItemAction;
}

export interface TakeoutArchiveResult {
  items: TakeoutImportItem[];
  processedFiles: string[];
  skippedFiles: string[];
  detectedCollections: string[];
}

export interface ShortlistEntry {
  place: SavedPlace;
  placeId: string;
  googleMapsUrl: string;
}

export interface GoogleMapsShortlistResult {
  includedPlaces: ShortlistEntry[];
  skippedMissingPlaceId: SavedPlace[];
  truncatedPlaces: SavedPlace[];
  placeIds: string[];
  routeUrls: { label: string; url: string; stopCount: number }[];
  markdownSummary: string;
  shortlistCsv: string;
  maxAllowed: number;
}

export interface WebShareTargetPayload {
  title: string;
  url: string;
  notes: string;
  rawText: string;
  platform?: BookingProviderName;
  suggestedName?: string;
  suggestedCategory?: PlaceCategory;
  suggestedCity?: string;
  suggestedCountry?: string;
  lat?: number;
  lng?: number;
  googlePlaceId?: string;
}

const KNOWN_CITY_HINTS: { pattern: RegExp; city: string; country: string }[] = [
  { pattern: /chiang[\s-]?mai/i, city: 'Chiang Mai', country: 'Thailand' },
  { pattern: /bangkok/i, city: 'Bangkok', country: 'Thailand' },
  { pattern: /phuket/i, city: 'Phuket', country: 'Thailand' },
  { pattern: /da[\s-]?nang/i, city: 'Da Nang', country: 'Vietnam' },
  { pattern: /hoi[\s-]?an/i, city: 'Hoi An', country: 'Vietnam' },
  { pattern: /hanoi/i, city: 'Hanoi', country: 'Vietnam' },
  { pattern: /ho[\s-]?chi[\s-]?minh|saigon/i, city: 'Ho Chi Minh City', country: 'Vietnam' },
  { pattern: /ubud/i, city: 'Ubud', country: 'Indonesia' },
  { pattern: /canggu/i, city: 'Canggu', country: 'Indonesia' },
  { pattern: /bali/i, city: 'Canggu', country: 'Indonesia' },
  { pattern: /kuala[\s-]?lumpur/i, city: 'Kuala Lumpur', country: 'Malaysia' },
  { pattern: /penang/i, city: 'Penang', country: 'Malaysia' },
  { pattern: /tokyo/i, city: 'Tokyo', country: 'Japan' },
  { pattern: /kyoto/i, city: 'Kyoto', country: 'Japan' },
  { pattern: /osaka/i, city: 'Osaka', country: 'Japan' },
  { pattern: /seoul/i, city: 'Seoul', country: 'South Korea' },
  { pattern: /taipei/i, city: 'Taipei', country: 'Taiwan' },
  { pattern: /colombo/i, city: 'Colombo', country: 'Sri Lanka' },
  { pattern: /kathmandu/i, city: 'Kathmandu', country: 'Nepal' },
  { pattern: /pokhara/i, city: 'Pokhara', country: 'Nepal' },
  { pattern: /medell[ií]n/i, city: 'Medellín', country: 'Colombia' },
  { pattern: /bogot[aá]/i, city: 'Bogotá', country: 'Colombia' },
  { pattern: /buenos[\s-]?aires/i, city: 'Buenos Aires', country: 'Argentina' },
  { pattern: /lima/i, city: 'Lima', country: 'Peru' },
  { pattern: /cusco/i, city: 'Cusco', country: 'Peru' },
  { pattern: /santiago/i, city: 'Santiago', country: 'Chile' },
  { pattern: /rio[\s-]?de[\s-]?janeiro/i, city: 'Rio de Janeiro', country: 'Brazil' },
  { pattern: /florian[oó]polis/i, city: 'Florianópolis', country: 'Brazil' },
  { pattern: /lisbon|lisboa/i, city: 'Lisbon', country: 'Portugal' },
  { pattern: /london/i, city: 'London', country: 'United Kingdom' },
  { pattern: /barcelona/i, city: 'Barcelona', country: 'Spain' },
  { pattern: /singapore/i, city: 'Singapore', country: 'Singapore' },
];

const COUNTRY_CODE_MAP: Record<string, string> = {
  TH: 'Thailand',
  VN: 'Vietnam',
  ID: 'Indonesia',
  MY: 'Malaysia',
  JP: 'Japan',
  KR: 'South Korea',
  TW: 'Taiwan',
  LK: 'Sri Lanka',
  NP: 'Nepal',
  CO: 'Colombia',
  AR: 'Argentina',
  PE: 'Peru',
  CL: 'Chile',
  BR: 'Brazil',
  UY: 'Uruguay',
  SG: 'Singapore',
  PH: 'Philippines',
  KH: 'Cambodia',
  LA: 'Laos',
  GB: 'United Kingdom',
  UK: 'United Kingdom',
  PT: 'Portugal',
  ES: 'Spain',
  US: 'United States',
  MX: 'Mexico',
};

const VALID_PLACE_CATEGORIES = new Set<PlaceCategory>([
  'apartment',
  'hotel',
  'hostel',
  'coliving',
  'coworking',
  'gym',
  'swimming_pool',
  'yoga_studio',
  'cafe',
  'restaurant',
  'supermarket',
  'pharmacy',
  'hospital',
  'laundry',
  'scooter_rental',
  'bicycle_rental',
  'transport_station',
  'beach',
  'hiking_trail',
  'tourist_attraction',
  'bar',
  'social_venue',
  'activity',
  'custom',
]);

/**
 * Validates that a string looks like a genuine Google Place ID (never synthetic placeholders).
 */
export function isValidGooglePlaceId(placeId?: string | null): placeId is string {
  if (typeof placeId !== 'string') return false;
  const trimmed = placeId.trim();
  if (trimmed.length < 10 || trimmed.length > 200) return false;
  if (!/^[A-Za-z0-9_-]+$/.test(trimmed)) return false;
  if (/^(mock|fake|demo|test|example|placeholder|unknown|null|undefined)/i.test(trimmed)) {
    return false;
  }
  return true;
}

export function isValidLatLngPair(lat?: number, lng?: number): boolean {
  return (
    typeof lat === 'number' &&
    Number.isFinite(lat) &&
    lat >= -90 &&
    lat <= 90 &&
    typeof lng === 'number' &&
    Number.isFinite(lng) &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Enforces Google Maps Platform Terms of Service §3.2.3(b):
 * Never plot coordinates sourced from the Google Places API on a non-Google map
 * (such as Leaflet / OpenStreetMap) or export them as KML/CSV coordinates.
 * User-authored OSM pins, Takeout exports, My Maps files, and pasted URLs remain plottable.
 */
export function canPlotPlaceOnOpenStreetMap(
  place?: Pick<SavedPlace, 'lat' | 'lng' | 'coordinatesOrigin' | 'source'> | null
): boolean {
  if (!place || !hasValidCoordinates(place)) return false;
  if (place.coordinatesOrigin === 'google_places_api') return false;
  if (
    !place.coordinatesOrigin &&
    typeof place.source === 'string' &&
    place.source.toLowerCase().includes('google places api')
  ) {
    return false;
  }
  return true;
}

export function neutralizeCsvCell(value: unknown, isNumeric = false): string {
  const str = String(value ?? '');
  if (!isNumeric && /^[=+\-@\t\r]/.test(str)) {
    return `"'${str.replace(/"/g, '""')}"`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

/**
 * Suggests a NomadHQ PlaceCategory from free-text keywords (name, notes, folder/list name, tags).
 */
export function suggestPlaceCategory(text: string, explicitCategory?: string): PlaceCategory {
  if (explicitCategory) {
    const normExplicit = explicitCategory.trim().toLowerCase().replace(/[\s-]+/g, '_') as PlaceCategory;
    if (VALID_PLACE_CATEGORIES.has(normExplicit)) {
      return normExplicit;
    }
  }
  const t = `${explicitCategory || ''} ${text}`.toLowerCase();
  if (/\bcowork|\bco-work|\bworkspace\b|\bpunspace\b|\bwork\s?hub\b/.test(t)) return 'coworking';
  if (/\bcoliv|\bco-liv/.test(t)) return 'coliving';
  if (/\bapartment\b|\bcondo\b|\bairbnb\b|\bloft\b|\bserviced\s+flat\b|\b(?!flat\s+white\b)flat\b|\bstudio\s+(apartment|flat|room|stay)\b/.test(t)) return 'apartment';
  if (/\bhostel\b|\bbackpacker/.test(t)) return 'hostel';
  if (/\bhotel\b|\bresort\b|\binn\b|\bsuites?\b|\blodge\b/.test(t)) return 'hotel';
  if (/\bgym\b|\bfitness\b|\bcrossfit\b|\bbarbell\b|\bweights\b|\bstrength\s+(training|gym|club)\b/.test(t)) return 'gym';
  if (/\bswim|\bpool\b|\baquatic\b/.test(t)) return 'swimming_pool';
  if (/\byoga\b|\bpilates\b|\bmeditation\b/.test(t)) return 'yoga_studio';
  if (/\bcafe\b|\bcafé\b|\bcoffee\b|\bespresso\b|\broaster|\bmatcha\b|\bbakery\b|\bflat\s+white\b/.test(t)) return 'cafe';
  if (/\brestaurant\b|\bbistro\b|\bkitchen\b|\bnoodles?\b|\bramen\b|\bsushi\b|\bdining\b|\beatery\b|\bsteakhouse\b|\bpizza\b|\btacos?\b|\bfood\s+(court|hall|stall)\b/.test(t)) return 'restaurant';
  if (/\bsupermarket\b|\bgrocery\b|\bgroceries\b|\bhypermarket\b|\brimping\b|\bcarrefour\b|\bnight\s+market\b|\bmarket\b/.test(t)) return 'supermarket';
  if (/\bpharmacy\b|\bchemist\b|\bdrugstore\b/.test(t)) return 'pharmacy';
  if (/\bhospital\b|\bclinic\b|\bmedical\b|\bdental\b|\bdoctor\b/.test(t)) return 'hospital';
  if (/\blaundry\b|\blaundromat\b/.test(t)) return 'laundry';
  if (/\bscooter\b|\bmotorbike\b|\bmoped\b/.test(t)) return 'scooter_rental';
  if (/\bbicycle\b|\bbike\s?rent|\bcycling\b/.test(t)) return 'bicycle_rental';
  if (/\bstation\b|\bairport\b|\bterminal\b|\bbus\s?stop\b|\bmetro\b|\bmrt\b|\bbts\b|\btrain\b/.test(t)) return 'transport_station';
  if (/\bbeach\b|\bcove\b|\bsurf\b/.test(t)) return 'beach';
  if (/\bhike\b|\bhiking\b|\btrail\b|\btrek\b|\bmountain\b|\bsummit\b|\bwaterfall\b|\bnational\s+park\b/.test(t)) return 'hiking_trail';
  if (/\btemple\b|\bmuseum\b|\bgallery\b|\bpalace\b|\bmonument\b|\bviewpoint\b|\battraction\b|\blandmark\b|\bpark\b/.test(t)) return 'tourist_attraction';
  if (/\bbar\b|\bpub\b|\bcocktail\b|\bbrewery\b|\brooftop\b|\bspeakeasy\b|\bnightclub\b/.test(t)) return 'bar';
  if (/\bmeetup\b|\bsocial\s+(club|venue|hub)\b|\bcommunity\s+(hub|space)\b/.test(t)) return 'social_venue';
  return 'custom';
}

/**
 * Maps Google Places API (New) primaryType / types to a NomadHQ PlaceCategory.
 */
export function mapGooglePlaceTypesToCategory(
  types: string[] = [],
  primaryType?: string,
  name = ''
): PlaceCategory {
  const all = [primaryType, ...types].filter(Boolean).map((s) => String(s).toLowerCase());
  const has = (candidates: string[]) => all.some((t) => candidates.includes(t));

  if (has(['coworking_space'])) return 'coworking';
  if (has(['hostel'])) return 'hostel';
  if (has(['hotel', 'resort_hotel', 'motel', 'bed_and_breakfast', 'inn', 'lodging'])) return 'hotel';
  if (has(['extended_stay_hotel', 'apartment_building', 'apartment_complex', 'condominium_complex'])) return 'apartment';
  if (has(['gym', 'fitness_center', 'athletic_field', 'sports_club'])) return 'gym';
  if (has(['swimming_pool'])) return 'swimming_pool';
  if (has(['yoga_studio'])) return 'yoga_studio';
  if (has(['cafe', 'coffee_shop', 'tea_house', 'bakery'])) return 'cafe';
  if (has(['bar', 'pub', 'wine_bar', 'night_club', 'cocktail_bar'])) return 'bar';
  if (has(['restaurant', 'meal_takeaway', 'food_court', 'bistro', 'diner'])) return 'restaurant';
  if (has(['supermarket', 'grocery_store', 'market', 'asian_grocery_store'])) return 'supermarket';
  if (has(['pharmacy', 'drugstore'])) return 'pharmacy';
  if (has(['hospital', 'medical_clinic', 'doctor', 'dentist'])) return 'hospital';
  if (has(['laundry'])) return 'laundry';
  if (has(['transit_station', 'train_station', 'subway_station', 'bus_station', 'airport', 'ferry_terminal'])) {
    return 'transport_station';
  }
  if (has(['beach'])) return 'beach';
  if (has(['hiking_area', 'national_park', 'state_park'])) return 'hiking_trail';
  if (has(['tourist_attraction', 'museum', 'art_gallery', 'historical_landmark', 'cultural_landmark', 'park'])) {
    return 'tourist_attraction';
  }
  return suggestPlaceCategory(name);
}

/**
 * Extracts city, country, and neighbourhood from Google Places API (New) addressComponents.
 */
export function extractLocationFromAddressComponents(
  addressComponents?: { longText?: string; shortText?: string; types?: string[] }[],
  formattedAddress?: string
): { city?: string; country?: string; neighbourhood?: string } {
  let city: string | undefined;
  let country: string | undefined;
  let neighbourhood: string | undefined;

  if (Array.isArray(addressComponents)) {
    for (const comp of addressComponents) {
      const types = comp.types || [];
      if (!country && types.includes('country') && comp.longText) {
        country = comp.longText;
      }
      if (!city && (types.includes('locality') || types.includes('postal_town')) && comp.longText) {
        city = comp.longText;
      }
      if (!city && types.includes('administrative_area_level_1') && comp.longText) {
        city = comp.longText;
      }
      if (
        !neighbourhood &&
        (types.includes('neighborhood') ||
          types.includes('sublocality_level_1') ||
          types.includes('sublocality')) &&
        comp.longText
      ) {
        neighbourhood = comp.longText;
      }
    }
  }

  if ((!city || !country) && formattedAddress) {
    const inferred = inferCityCountryFromText(formattedAddress);
    if (!city && inferred?.city) city = inferred.city;
    if (!country && inferred?.country) country = inferred.country;
  }

  return { city, country, neighbourhood };
}

export function inferCityCountryFromText(text: string): { city: string; country: string } | undefined {
  for (const hint of KNOWN_CITY_HINTS) {
    if (hint.pattern.test(text)) {
      return { city: hint.city, country: hint.country };
    }
  }
  return undefined;
}

/**
 * Extracts strictly present metadata (Place ID, coordinates, name) from a Google Maps URL.
 * Never fabricates coordinates or Place IDs.
 */
export function extractGoogleMapsMetadataFromUrl(rawUrl: string): {
  lat?: number;
  lng?: number;
  googlePlaceId?: string;
  suggestedName?: string;
} {
  if (!isSafeHttpUrl(rawUrl)) return {};
  try {
    const url = new URL(rawUrl.trim());
    let lat: number | undefined;
    let lng: number | undefined;
    let googlePlaceId: string | undefined;
    let suggestedName: string | undefined;

    const candidatePlaceId =
      url.searchParams.get('query_place_id') ||
      url.searchParams.get('place_id') ||
      url.searchParams.get('placeId');
    if (isValidGooglePlaceId(candidatePlaceId)) {
      googlePlaceId = candidatePlaceId.trim();
    }

    // Exact pin syntax (!3dLAT!4dLNG) takes precedence over viewport (@LAT,LNG)
    const pinMatch = rawUrl.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
    if (pinMatch) {
      const pLat = Number(pinMatch[1]);
      const pLng = Number(pinMatch[2]);
      if (isValidLatLngPair(pLat, pLng)) {
        lat = pLat;
        lng = pLng;
      }
    } else {
      const atMatch = url.pathname.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
      if (atMatch) {
        const aLat = Number(atMatch[1]);
        const aLng = Number(atMatch[2]);
        if (isValidLatLngPair(aLat, aLng)) {
          lat = aLat;
          lng = aLng;
        }
      }
    }

    // Coordinate pair inside ?q=lat,lng or ?query=lat,lng or ?ll=lat,lng
    if (lat === undefined || lng === undefined) {
      const qCoordSource =
        url.searchParams.get('ll') ||
        url.searchParams.get('q') ||
        url.searchParams.get('query') ||
        '';
      const qCoordMatch = qCoordSource.trim().match(/^(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)$/);
      if (qCoordMatch) {
        const qLat = Number(qCoordMatch[1]);
        const qLng = Number(qCoordMatch[2]);
        if (isValidLatLngPair(qLat, qLng)) {
          lat = qLat;
          lng = qLng;
        }
      }
    }

    const placeSlug = url.pathname.match(/\/maps\/place\/([^/]+)/);
    if (placeSlug && placeSlug[1]) {
      suggestedName = decodeURIComponent(placeSlug[1]).replace(/\+/g, ' ').trim();
    } else {
      const qParam = url.searchParams.get('q') || url.searchParams.get('query');
      if (qParam && !/^-?\d+\.\d+\s*,\s*-?\d+\.\d+$/.test(qParam.trim())) {
        suggestedName = qParam.replace(/\+/g, ' ').trim();
      }
    }

    return { lat, lng, googlePlaceId, suggestedName };
  } catch {
    return {};
  }
}

/**
 * RFC-4180 compliant CSV parser handling quoted fields, escaped quotes (""),
 * and embedded newlines inside quoted notes.
 */
export function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const cleaned = csvText.replace(/^\uFEFF/, '');

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) {
    rows.push(row);
  }
  return rows;
}

function buildDuplicateMetadata(
  candidate: { name: string; city?: string; url?: string; lat?: number; lng?: number; googlePlaceId?: string },
  existing: SavedPlace[]
): {
  isDuplicate: boolean;
  duplicatePlaceId?: string;
  duplicatePlaceName?: string;
  duplicateHasSameUrl?: boolean;
  action: ImportItemAction;
} {
  let match: SavedPlace | undefined;
  if (candidate.googlePlaceId) {
    match = existing.find(
      (p) => p.googlePlaceId && p.googlePlaceId.trim() === candidate.googlePlaceId!.trim()
    );
  }
  if (!match) {
    const potential = findPotentialDuplicates(candidate, existing);
    match = potential[0];
  }

  if (!match) {
    return { isDuplicate: false, action: 'import' };
  }

  const normUrl = candidate.url?.trim().toLowerCase();
  const duplicateHasSameUrl = Boolean(
    normUrl &&
      (match.website?.trim().toLowerCase() === normUrl ||
        match.providerLinks.some((l) => l.url.trim().toLowerCase() === normUrl))
  );

  return {
    isDuplicate: true,
    duplicatePlaceId: match.id,
    duplicatePlaceName: match.name,
    duplicateHasSameUrl,
    action: normUrl && !duplicateHasSameUrl ? 'attach_link' : 'skip',
  };
}

function cleanCollectionLabelFromFilename(filename: string): string {
  const base = filename.split('/').pop() || filename;
  const withoutExt = base.replace(/\.(csv|json|geojson|kml|kmz)$/i, '').trim();
  if (!withoutExt || /^saved places$/i.test(withoutExt)) {
    return 'Google Maps Saved Places';
  }
  return withoutExt.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function parseAddressCityCountry(
  address?: string,
  countryCode?: string,
  fallbackText?: string
): { city: string; country: string } {
  const combined = `${address || ''} ${fallbackText || ''}`;
  const hint = inferCityCountryFromText(combined);
  if (hint) return hint;

  let country = countryCode ? COUNTRY_CODE_MAP[countryCode.toUpperCase()] || countryCode : '';
  let city = '';

  if (address) {
    const parts = address
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!country && parts.length >= 2) {
      country = parts[parts.length - 1];
    }
    if (parts.length >= 3) {
      city = parts[parts.length - 2].replace(/\b\d{4,6}\b/g, '').trim();
    } else if (parts.length === 2) {
      city = parts[0];
    }
  }

  return {
    city: city || 'Unknown',
    country: country || 'Unknown',
  };
}

/**
 * Parses Google Takeout `Saved Places.json` (GeoJSON FeatureCollection) or standard GeoJSON.
 * Preserves original URL, personal comment/note, address, and collection name.
 * Never invents missing coordinates or Place IDs (treats Google Takeout's [0,0] placeholder as unpinned).
 */
export function parseGoogleTakeoutSavedJson(
  jsonText: string,
  existing: SavedPlace[],
  sourceListName = 'Google Maps Saved Places'
): TakeoutImportItem[] {
  const parsed = JSON.parse(jsonText);
  const features = Array.isArray(parsed?.features) ? parsed.features : [];
  const items: TakeoutImportItem[] = [];

  features.forEach((feature: Record<string, unknown>, idx: number) => {
    const props = (feature?.properties || {}) as Record<string, unknown>;
    const locationObj = (props.Location || props.location || {}) as Record<string, unknown>;
    const geometry = (feature?.geometry || {}) as { type?: string; coordinates?: unknown[] };

    const rawName = String(
      props.Title ||
        props.title ||
        props.name ||
        locationObj['Business Name'] ||
        locationObj.name ||
        ''
    ).trim();

    const rawUrl = String(
      props['Google Maps URL'] ||
        props.google_maps_url ||
        props.url ||
        props.website ||
        ''
    ).trim();
    const safeUrl = isSafeHttpUrl(rawUrl) ? rawUrl : undefined;
    const urlMeta = safeUrl ? extractGoogleMapsMetadataFromUrl(safeUrl) : {};

    const name = rawName || urlMeta.suggestedName || 'Unnamed Saved Place';
    const comment = String(props.Comment || props.comment || '').trim();
    const note = String(props.Note || props.note || props.notes || props.description || '').trim();
    const notes = [note, comment].filter(Boolean).join(note && comment && note !== comment ? ' — ' : '');

    const address = String(locationObj.Address || props.address || '').trim() || undefined;
    const countryCode = String(locationObj['Country Code'] || '').trim() || undefined;

    // Extract genuine coordinates only (Google Takeout emits [0, 0] when coords are missing)
    let lat: number | undefined;
    let lng: number | undefined;

    if (geometry.type === 'Point' && Array.isArray(geometry.coordinates) && geometry.coordinates.length >= 2) {
      const gLng = Number(geometry.coordinates[0]);
      const gLat = Number(geometry.coordinates[1]);
      const isTakeoutZeroPlaceholder =
        gLat === 0 &&
        gLng === 0 &&
        Boolean(props['Google Maps URL'] || props.Title || locationObj['Business Name']);
      if (isValidLatLngPair(gLat, gLng) && !isTakeoutZeroPlaceholder) {
        lat = gLat;
        lng = gLng;
      }
    }

    if ((lat === undefined || lng === undefined) && locationObj['Geo Coordinates']) {
      const geo = locationObj['Geo Coordinates'] as Record<string, unknown>;
      const gLat = Number(geo.Latitude ?? geo.latitude);
      const gLng = Number(geo.Longitude ?? geo.longitude);
      if (isValidLatLngPair(gLat, gLng) && !(gLat === 0 && gLng === 0)) {
        lat = gLat;
        lng = gLng;
      }
    }

    if ((lat === undefined || lng === undefined) && isValidLatLngPair(urlMeta.lat, urlMeta.lng)) {
      lat = urlMeta.lat;
      lng = urlMeta.lng;
    }

    const explicitPlaceId = String(
      props.googlePlaceId || props.google_place_id || props.place_id || ''
    ).trim();
    const googlePlaceId = isValidGooglePlaceId(explicitPlaceId)
      ? explicitPlaceId
      : urlMeta.googlePlaceId;

    const explicitCity = String(props.city || '').trim();
    const explicitCountry = String(props.country || '').trim();
    const inferredLoc = parseAddressCityCountry(address, countryCode, `${name} ${notes}`);
    const city = explicitCity || inferredLoc.city;
    const country = explicitCountry || inferredLoc.country;

    const listFromProps = String(props.collection || props.list || props.folder || '').trim();
    const suggestedCollectionName = listFromProps || sourceListName;

    const category = suggestPlaceCategory(
      `${name} ${notes} ${suggestedCollectionName}`,
      typeof props.category === 'string' ? props.category : undefined
    );

    const dup = buildDuplicateMetadata(
      { name, city: city !== 'Unknown' ? city : undefined, url: safeUrl, lat, lng, googlePlaceId },
      existing
    );

    items.push({
      id: `takeout-json-${idx}-${Date.now()}`,
      name,
      notes,
      originalUrl: safeUrl,
      platform: safeUrl ? parseExternalLink(safeUrl).platform : 'Google Maps',
      category,
      city,
      country,
      address,
      lat,
      lng,
      googlePlaceId,
      tags: ['google-takeout'],
      sourceFormat: props['Google Maps URL'] || props.Title ? 'google_takeout_json' : 'geojson',
      sourceLabel: props['Google Maps URL'] || props.Title ? 'Google Takeout JSON' : 'GeoJSON Import',
      suggestedCollectionName,
      suggestedCollectionNames: suggestedCollectionName ? [suggestedCollectionName] : [],
      ...dup,
    });
  });

  return items;
}

/**
 * Parses Google Takeout Saved List CSVs (`Title,Note,URL,Tags,Comment`)
 * as well as Google My Maps and NomadHQ CSV exports.
 * Preserves original URL, personal notes, tags, and list/collection name.
 * Never invents missing coordinates or Place IDs.
 */
export function parseGoogleTakeoutCsv(
  csvText: string,
  existing: SavedPlace[],
  filenameOrListName = 'Google Maps Saved List'
): TakeoutImportItem[] {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) return [];

  // Google Takeout CSVs sometimes include a list-title header line before the column headers
  let headerRowIdx = 0;
  for (let r = 0; r < Math.min(rows.length, 4); r++) {
    const lowerCells = rows[r].map((c) => c.toLowerCase().trim());
    if (lowerCells.some((c) => ['title', 'name', 'place', 'url'].includes(c))) {
      headerRowIdx = r;
      break;
    }
  }

  const headers = rows[headerRowIdx].map((h) => h.toLowerCase().trim());
  const findCol = (names: string[]) => headers.findIndex((h) => names.includes(h));

  const titleIdx = findCol(['title', 'name', 'place', 'place name']);
  const noteIdx = findCol(['note', 'notes', 'description']);
  const commentIdx = findCol(['comment', 'comments']);
  const primaryUrlIdx = findCol(['primary_url', 'url', 'link', 'website']);
  const googleMapsUrlIdx = findCol(['google maps url', 'google_maps_url']);
  const tagsIdx = findCol(['tags', 'tag']);
  const cityIdx = findCol(['city']);
  const countryIdx = findCol(['country']);
  const neighbourhoodIdx = findCol(['neighbourhood', 'neighborhood']);
  const addressIdx = findCol(['address']);
  const catIdx = findCol(['category', 'type']);
  const latIdx = findCol(['lat', 'latitude']);
  const lngIdx = findCol(['lng', 'lon', 'longitude']);
  const wktIdx = findCol(['wkt', 'geometry']);
  const colIdx = findCol(['collection', 'collections', 'list', 'folder']);
  const placeIdIdx = findCol(['google_place_id', 'googleplaceid', 'place_id', 'placeid']);

  const isTakeoutCsv =
    headers.includes('title') && (headers.includes('url') || headers.includes('comment') || headers.includes('note'));
  const defaultListName = cleanCollectionLabelFromFilename(filenameOrListName);

  const items: TakeoutImportItem[] = [];

  for (let i = headerRowIdx + 1; i < rows.length; i++) {
    const cols = rows[i];
    const primaryUrlCandidate = primaryUrlIdx >= 0 ? (cols[primaryUrlIdx] || '').trim() : '';
    const gmapsUrlCandidate = googleMapsUrlIdx >= 0 ? (cols[googleMapsUrlIdx] || '').trim() : '';
    const rawUrl = primaryUrlCandidate || gmapsUrlCandidate;
    const safeUrl = isSafeHttpUrl(rawUrl) ? rawUrl : undefined;
    const urlMeta = safeUrl ? extractGoogleMapsMetadataFromUrl(safeUrl) : {};

    const rawName = (titleIdx >= 0 ? cols[titleIdx] : cols[0])?.trim() || '';
    const name = rawName || urlMeta.suggestedName || '';
    if (!name && !safeUrl) continue;

    const notePart = noteIdx >= 0 ? (cols[noteIdx] || '').trim() : '';
    const commentPart = commentIdx >= 0 ? (cols[commentIdx] || '').trim() : '';
    const notes = [notePart, commentPart]
      .filter(Boolean)
      .filter((val, idx, arr) => arr.indexOf(val) === idx)
      .join(' — ');

    const neighbourhood = neighbourhoodIdx >= 0 ? (cols[neighbourhoodIdx] || '').trim() || undefined : undefined;
    const address = addressIdx >= 0 ? (cols[addressIdx] || '').trim() || undefined : undefined;

    let lat: number | undefined;
    let lng: number | undefined;

    if (latIdx >= 0 && lngIdx >= 0 && cols[latIdx] && cols[lngIdx]) {
      const parsedLat = Number(cols[latIdx]);
      const parsedLng = Number(cols[lngIdx]);
      if (isValidLatLngPair(parsedLat, parsedLng)) {
        lat = parsedLat;
        lng = parsedLng;
      }
    }

    // Parse WKT `POINT (lng lat)` exported by Google My Maps CSV
    if ((lat === undefined || lng === undefined) && wktIdx >= 0 && cols[wktIdx]) {
      const wktMatch = cols[wktIdx].match(/POINT\s*\(\s*(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s*\)/i);
      if (wktMatch) {
        const wLng = Number(wktMatch[1]);
        const wLat = Number(wktMatch[2]);
        if (isValidLatLngPair(wLat, wLng)) {
          lat = wLat;
          lng = wLng;
        }
      }
    }

    if ((lat === undefined || lng === undefined) && isValidLatLngPair(urlMeta.lat, urlMeta.lng)) {
      lat = urlMeta.lat;
      lng = urlMeta.lng;
    }

    const explicitPlaceId = placeIdIdx >= 0 ? (cols[placeIdIdx] || '').trim() : '';
    const googlePlaceId = isValidGooglePlaceId(explicitPlaceId)
      ? explicitPlaceId
      : urlMeta.googlePlaceId;

    const inferredLoc = parseAddressCityCountry(address, undefined, `${name} ${notes} ${safeUrl || ''}`);
    const city = (cityIdx >= 0 && cols[cityIdx]?.trim()) || inferredLoc.city;
    const country = (countryIdx >= 0 && cols[countryIdx]?.trim()) || inferredLoc.country;

    const parsedCollectionNames =
      colIdx >= 0 && cols[colIdx]
        ? cols[colIdx]
            .split(';')
            .map((c) => c.trim())
            .filter(Boolean)
        : [];
    const suggestedCollectionNames =
      parsedCollectionNames.length > 0 ? parsedCollectionNames : [defaultListName];
    const suggestedCollectionName = suggestedCollectionNames[0];

    const rawTags = tagsIdx >= 0 ? (cols[tagsIdx] || '') : '';
    const parsedTags = rawTags
      .split(/[;,]/)
      .map((t) => t.trim())
      .filter(Boolean);
    const tags = Array.from(new Set([isTakeoutCsv ? 'google-takeout' : 'imported-csv', ...parsedTags]));

    const explicitCat = catIdx >= 0 ? cols[catIdx] : undefined;
    const category = suggestPlaceCategory(
      `${name} ${notes} ${suggestedCollectionName} ${parsedTags.join(' ')}`,
      explicitCat
    );

    const dup = buildDuplicateMetadata(
      { name: name || 'Imported Place', city: city !== 'Unknown' ? city : undefined, url: safeUrl, lat, lng, googlePlaceId },
      existing
    );

    items.push({
      id: `csv-${i}-${Date.now()}`,
      name: name || 'Imported Place',
      notes,
      originalUrl: safeUrl,
      platform: safeUrl ? parseExternalLink(safeUrl).platform : isTakeoutCsv ? 'Google Maps' : 'Other',
      category,
      city,
      country,
      neighbourhood,
      address,
      lat,
      lng,
      googlePlaceId,
      tags,
      sourceFormat: isTakeoutCsv ? 'google_takeout_csv' : 'google_my_maps_csv',
      sourceLabel: isTakeoutCsv ? `Google Takeout (${defaultListName})` : `CSV (${defaultListName})`,
      suggestedCollectionName,
      suggestedCollectionNames,
      ...dup,
    });
  }

  return items;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'");
}

function stripKmlMarkup(raw: string): { plainText: string; extractedUrl?: string } {
  const withoutCdata = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  const decoded = decodeXmlEntities(withoutCdata);

  // Extract first http/https href or plain URL before stripping HTML tags
  const hrefMatch = decoded.match(/href=["'](https?:\/\/[^"']+)["']/i);
  const plainUrlMatch = decoded.match(/https?:\/\/[^\s"'<>]+/i);
  const rawCandidateUrl = hrefMatch?.[1] || plainUrlMatch?.[0];
  const extractedUrl = rawCandidateUrl && isSafeHttpUrl(rawCandidateUrl) ? rawCandidateUrl : undefined;

  const plainText = decoded
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s+/g, '\n')
    .trim();

  return { plainText, extractedUrl };
}

/**
 * Improved Google My Maps KML parser:
 * - Preserves <Folder><name> as suggested collection membership
 * - Extracts <ExtendedData> (<Data> / <SimpleData>) links, categories, Place IDs, and notes
 * - Strips HTML safely into plain text while preserving URLs
 * - Never fabricates missing coordinates or Place IDs
 */
export function parseEnhancedKMLString(
  xmlText: string,
  existing: SavedPlace[],
  fallbackCollectionName = 'Google My Maps Import'
): TakeoutImportItem[] {
  const items: TakeoutImportItem[] = [];
  let counter = 0;

  const parsePlacemarkBlock = (block: string, folderName?: string) => {
    const nameMatch = block.match(/<name[^>]*>([\s\S]*?)<\/name>/i);
    const descMatch = block.match(/<description[^>]*>([\s\S]*?)<\/description>/i);
    const addressMatch = block.match(/<address[^>]*>([\s\S]*?)<\/address>/i);
    const coordMatch = block.match(/<Point[^>]*>[\s\S]*?<coordinates[^>]*>([\s\S]*?)<\/coordinates>[\s\S]*?<\/Point>/i) ||
      block.match(/<coordinates[^>]*>([\s\S]*?)<\/coordinates>/i);

    const name = nameMatch ? stripKmlMarkup(nameMatch[1]).plainText || 'Unnamed Marker' : 'Unnamed Marker';
    const descParsed = descMatch ? stripKmlMarkup(descMatch[1]) : { plainText: '' };
    const address = addressMatch ? stripKmlMarkup(addressMatch[1]).plainText || undefined : undefined;

    // Parse <ExtendedData> key/value pairs
    const extData: Record<string, string> = {};
    const dataRegex = /<(?:Data|SimpleData)\s+[^>]*name=["']([^"']+)["'][^>]*>([\s\S]*?)<\/(?:Data|SimpleData)>/gi;
    let dm: RegExpExecArray | null;
    while ((dm = dataRegex.exec(block)) !== null) {
      const key = dm[1].trim().toLowerCase();
      const valBlock = dm[2];
      const valMatch = valBlock.match(/<value[^>]*>([\s\S]*?)<\/value>/i);
      const rawVal = valMatch ? valMatch[1] : valBlock;
      const cleanedVal = stripKmlMarkup(rawVal).plainText;
      if (cleanedVal) extData[key] = cleanedVal;
    }

    const candidateUrl =
      extData.primary_url ||
      extData.url ||
      extData.website ||
      extData.google_maps_url ||
      extData.link ||
      descParsed.extractedUrl;
    const originalUrl = candidateUrl && isSafeHttpUrl(candidateUrl) ? candidateUrl : undefined;
    const urlMeta = originalUrl ? extractGoogleMapsMetadataFromUrl(originalUrl) : {};

    let lat: number | undefined;
    let lng: number | undefined;
    if (coordMatch) {
      const firstCoordToken = coordMatch[1].trim().split(/\s+/)[0] || '';
      const parts = firstCoordToken.split(',').map(Number);
      if (parts.length >= 2 && isValidLatLngPair(parts[1], parts[0])) {
        lng = parts[0];
        lat = parts[1];
      }
    }
    if ((lat === undefined || lng === undefined) && isValidLatLngPair(urlMeta.lat, urlMeta.lng)) {
      lat = urlMeta.lat;
      lng = urlMeta.lng;
    }

    const explicitPlaceId =
      extData.google_place_id || extData.googleplaceid || extData.place_id || '';
    const googlePlaceId = isValidGooglePlaceId(explicitPlaceId)
      ? explicitPlaceId
      : urlMeta.googlePlaceId;

    const notes = extData.notes || descParsed.plainText || '';
    const inferredLoc = parseAddressCityCountry(address, undefined, `${name} ${notes} ${folderName || ''}`);
    const city = extData.city || inferredLoc.city;
    const country = extData.country || inferredLoc.country;

    const extCollections = extData.collections
      ? extData.collections
          .split(';')
          .map((c) => c.trim())
          .filter(Boolean)
      : [];
    const suggestedCollectionNames =
      extCollections.length > 0
        ? extCollections
        : [folderName || fallbackCollectionName];
    const suggestedCollectionName = suggestedCollectionNames[0];

    const category = suggestPlaceCategory(
      `${name} ${notes} ${suggestedCollectionName}`,
      extData.category
    );

    const dup = buildDuplicateMetadata(
      { name, city: city !== 'Unknown' ? city : undefined, url: originalUrl, lat, lng, googlePlaceId },
      existing
    );

    items.push({
      id: `kml-${counter++}-${Date.now()}`,
      name,
      notes,
      originalUrl,
      platform: originalUrl ? parseExternalLink(originalUrl).platform : 'Google My Maps',
      category,
      city,
      country,
      neighbourhood: extData.neighbourhood || undefined,
      address,
      lat,
      lng,
      googlePlaceId,
      tags: ['google-my-maps'],
      sourceFormat: 'google_my_maps_kml',
      sourceLabel: folderName ? `My Maps (${folderName})` : 'Google My Maps KML',
      suggestedCollectionName,
      suggestedCollectionNames,
      ...dup,
    });
  };

  // First extract placemarks grouped inside <Folder> blocks
  const folderRegex = /<Folder\b[^>]*>([\s\S]*?)<\/Folder>/gi;
  const remainingWithoutFolders = xmlText.replace(folderRegex, (_full, folderInner: string) => {
    const folderNameMatch = folderInner.match(/<name[^>]*>([\s\S]*?)<\/name>/i);
    const folderName = folderNameMatch
      ? stripKmlMarkup(folderNameMatch[1]).plainText || undefined
      : undefined;
    const placemarkRegex = /<Placemark\b[^>]*>([\s\S]*?)<\/Placemark>/gi;
    let pm: RegExpExecArray | null;
    while ((pm = placemarkRegex.exec(folderInner)) !== null) {
      parsePlacemarkBlock(pm[1], folderName);
    }
    return '';
  });

  // Then parse any root-level <Placemark> blocks outside <Folder>
  const docNameMatch = remainingWithoutFolders.match(/<Document\b[^>]*>[\s\S]*?<name[^>]*>([\s\S]*?)<\/name>/i);
  const docName = docNameMatch ? stripKmlMarkup(docNameMatch[1]).plainText || undefined : undefined;
  const rootPlacemarkRegex = /<Placemark\b[^>]*>([\s\S]*?)<\/Placemark>/gi;
  let rpm: RegExpExecArray | null;
  while ((rpm = rootPlacemarkRegex.exec(remainingWithoutFolders)) !== null) {
    parsePlacemarkBlock(rpm[1], docName);
  }

  return items;
}

/**
 * Parses a Google Takeout .zip archive or KMZ archive containing Saved Lists CSVs,
 * Saved Places.json, and/or KML files.
 */
export async function parseGoogleTakeoutZip(
  data: ArrayBuffer | Uint8Array | Blob,
  existing: SavedPlace[]
): Promise<TakeoutArchiveResult> {
  const zip = await JSZip.loadAsync(data);
  const items: TakeoutImportItem[] = [];
  const processedFiles: string[] = [];
  const skippedFiles: string[] = [];

  const entries = Object.values(zip.files).filter((entry) => !entry.dir);

  for (const entry of entries) {
    const lower = entry.name.toLowerCase();
    // Skip macOS metadata and non-place Takeout files
    if (lower.includes('__macosx/') || lower.endsWith('.ds_store')) {
      continue;
    }

    try {
      if (lower.endsWith('.csv')) {
        const text = await entry.async('string');
        const parsed = parseGoogleTakeoutCsv(text, existing, entry.name);
        if (parsed.length > 0) {
          items.push(...parsed);
          processedFiles.push(entry.name);
        } else {
          skippedFiles.push(entry.name);
        }
      } else if (lower.endsWith('.json') || lower.endsWith('.geojson')) {
        const text = await entry.async('string');
        const parsed = parseGoogleTakeoutSavedJson(
          text,
          existing,
          cleanCollectionLabelFromFilename(entry.name)
        );
        if (parsed.length > 0) {
          items.push(...parsed);
          processedFiles.push(entry.name);
        } else {
          skippedFiles.push(entry.name);
        }
      } else if (lower.endsWith('.kml')) {
        const xml = await entry.async('string');
        const parsed = parseEnhancedKMLString(
          xml,
          existing,
          cleanCollectionLabelFromFilename(entry.name)
        );
        if (parsed.length > 0) {
          items.push(...parsed);
          processedFiles.push(entry.name);
        } else {
          skippedFiles.push(entry.name);
        }
      } else {
        skippedFiles.push(entry.name);
      }
    } catch {
      skippedFiles.push(entry.name);
    }
  }

  // Detect and flag intra-batch duplicates (e.g. a Takeout ZIP containing both Saved Places.json
  // and Favourite places.csv with the same place) while preserving collection membership & notes.
  const deduplicatedItems: TakeoutImportItem[] = [];
  for (const item of items) {
    const prior = deduplicatedItems.find((prev) => {
      if (prev.duplicateWithinBatch) return false;
      if (item.googlePlaceId && prev.googlePlaceId && item.googlePlaceId === prev.googlePlaceId) {
        return true;
      }
      if (
        item.originalUrl &&
        prev.originalUrl &&
        item.originalUrl.trim().toLowerCase() === prev.originalUrl.trim().toLowerCase()
      ) {
        return true;
      }
      const sameName = item.name.trim().toLowerCase() === prev.name.trim().toLowerCase();
      const sameCity =
        item.city === 'Unknown' ||
        prev.city === 'Unknown' ||
        item.city.trim().toLowerCase() === prev.city.trim().toLowerCase();
      return sameName && sameCity;
    });

    if (prior) {
      // Merge extra list membership, Place ID, coordinates, and notes onto the primary batch item
      const mergedCollections = Array.from(
        new Set([
          ...(prior.suggestedCollectionNames || (prior.suggestedCollectionName ? [prior.suggestedCollectionName] : [])),
          ...(item.suggestedCollectionNames || (item.suggestedCollectionName ? [item.suggestedCollectionName] : [])),
        ])
      );
      prior.suggestedCollectionNames = mergedCollections;
      if (!prior.googlePlaceId && item.googlePlaceId) prior.googlePlaceId = item.googlePlaceId;
      if (!prior.originalUrl && item.originalUrl) prior.originalUrl = item.originalUrl;
      if (prior.lat === undefined && item.lat !== undefined && item.lng !== undefined) {
        prior.lat = item.lat;
        prior.lng = item.lng;
      }
      if (item.notes && !prior.notes.includes(item.notes)) {
        prior.notes = prior.notes ? `${prior.notes} — ${item.notes}` : item.notes;
      }
      deduplicatedItems.push({
        ...item,
        isDuplicate: true,
        duplicateWithinBatch: true,
        duplicatePlaceName: prior.name,
        action: 'skip',
      });
    } else {
      deduplicatedItems.push(item);
    }
  }

  const detectedCollections = Array.from(
    new Set(
      deduplicatedItems
        .flatMap((item) => item.suggestedCollectionNames || (item.suggestedCollectionName ? [item.suggestedCollectionName] : []))
        .filter((c): c is string => Boolean(c))
    )
  );

  return {
    items: deduplicatedItems,
    processedFiles,
    skippedFiles,
    detectedCollections,
  };
}

/**
 * Exports pinned places to Google My Maps compatible KML grouped into <Folder> layers
 * by collection name, preserving notes, links, categories, and verified Place IDs.
 * Never fabricates coordinates for unpinned places and omits Google Places API-sourced pins.
 */
export function exportPlacesToEnhancedKML(
  places: SavedPlace[],
  collections: PlaceCollection[] = [],
  title = 'NomadHQ Places'
): { kml: string; exportedCount: number; skippedUnpinnedCount: number } {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const collectionMap = new Map(collections.map((c) => [c.id, c.name]));
  const pinned = places.filter((p) => canPlotPlaceOnOpenStreetMap(p));
  const skippedUnpinnedCount = places.length - pinned.length;

  const folders = new Map<string, SavedPlace[]>();
  for (const place of pinned) {
    const firstColName = place.collectionIds
      .map((id) => collectionMap.get(id))
      .find((name): name is string => Boolean(name));
    const folderName = firstColName || `${place.city} — Saved Places`;
    const list = folders.get(folderName) || [];
    list.push(place);
    folders.set(folderName, list);
  }

  const renderPlacemark = (p: SavedPlace) => {
    const primaryUrl = p.providerLinks[0]?.url || p.website || '';
    const colNames = p.collectionIds
      .map((id) => collectionMap.get(id))
      .filter((name): name is string => Boolean(name))
      .join('; ');
    const googleMapsUrl = buildGoogleMapsPlaceUrl({
      name: p.name,
      city: p.city,
      country: p.country,
      lat: p.lat,
      lng: p.lng,
      googlePlaceId: p.googlePlaceId,
    });
    const descLines = [
      `Category: ${p.category}`,
      `Location: ${[p.neighbourhood, p.city, p.country].filter(Boolean).join(', ')}`,
      p.notes ? `Notes: ${p.notes}` : '',
      primaryUrl ? `Link: ${primaryUrl}` : '',
      `Google Maps: ${googleMapsUrl}`,
    ].filter(Boolean);

    const extFields = [
      ['category', p.category],
      ['city', p.city],
      ['country', p.country],
      ['neighbourhood', p.neighbourhood || ''],
      ['status', p.status],
      ['notes', p.notes],
      ['collections', colNames],
      ['primary_url', primaryUrl],
      ['google_maps_url', googleMapsUrl],
      ...(isValidGooglePlaceId(p.googlePlaceId) ? [['google_place_id', p.googlePlaceId]] : []),
    ]
      .filter(([, value]) => Boolean(value))
      .map(
        ([key, value]) =>
          `        <Data name="${esc(key)}"><value>${esc(value)}</value></Data>`
      )
      .join('\n');

    return `      <Placemark>
        <name>${esc(p.name)}</name>
        <description>${esc(descLines.join('\n'))}</description>${
          p.address ? `\n        <address>${esc(p.address)}</address>` : ''
        }
        <ExtendedData>
${extFields}
        </ExtendedData>
        <Point><coordinates>${p.lng},${p.lat},0</coordinates></Point>
      </Placemark>`;
  };

  const folderBlocks = Array.from(folders.entries())
    .map(
      ([folderName, folderPlaces]) => `    <Folder>
      <name>${esc(folderName)}</name>
${folderPlaces.map(renderPlacemark).join('\n')}
    </Folder>`
    )
    .join('\n');

  const kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>${esc(title)}</name>
${folderBlocks}
  </Document>
</kml>`;

  return {
    kml,
    exportedCount: pinned.length,
    skippedUnpinnedCount,
  };
}

/**
 * Exports all places (pinned and unpinned) to an enriched CSV compatible with
 * Google My Maps and spreadsheet workflows, preserving original links, notes,
 * collection membership, and verified Google Place IDs without inventing missing values.
 */
export function exportPlacesToEnhancedCSV(
  places: SavedPlace[],
  collections: PlaceCollection[] = []
): string {
  const collectionMap = new Map(collections.map((c) => [c.id, c.name]));

  const header = [
    'name',
    'category',
    'city',
    'country',
    'neighbourhood',
    'address',
    'status',
    'price',
    'currency',
    'frequency',
    'lat',
    'lng',
    'notes',
    'collections',
    'primary_url',
    'google_maps_url',
    'google_place_id',
  ];

  const rows = places.map((p) => {
    const colNames = p.collectionIds
      .map((id) => collectionMap.get(id))
      .filter((name): name is string => Boolean(name))
      .join('; ');
    const primaryUrl = p.providerLinks[0]?.url || p.website || '';
    const exportableCoords = canPlotPlaceOnOpenStreetMap(p);
    const googleMapsUrl = buildGoogleMapsPlaceUrl({
      name: p.name,
      city: p.city,
      country: p.country,
      lat: exportableCoords ? p.lat : undefined,
      lng: exportableCoords ? p.lng : undefined,
      googlePlaceId: p.googlePlaceId,
    });
    return [
      neutralizeCsvCell(p.name),
      neutralizeCsvCell(p.category),
      neutralizeCsvCell(p.city),
      neutralizeCsvCell(p.country),
      neutralizeCsvCell(p.neighbourhood || ''),
      neutralizeCsvCell(p.address || ''),
      neutralizeCsvCell(p.status),
      neutralizeCsvCell(p.price ?? '', true),
      neutralizeCsvCell(p.priceCurrency),
      neutralizeCsvCell(p.pricingFrequency),
      neutralizeCsvCell(exportableCoords ? p.lat : '', true),
      neutralizeCsvCell(exportableCoords ? p.lng : '', true),
      neutralizeCsvCell(p.notes),
      neutralizeCsvCell(colNames),
      neutralizeCsvCell(primaryUrl),
      neutralizeCsvCell(googleMapsUrl),
      neutralizeCsvCell(isValidGooglePlaceId(p.googlePlaceId) ? p.googlePlaceId : ''),
    ].join(',');
  });

  return [header.join(','), ...rows].join('\n');
}

/**
 * Builds a compliant Google Maps shortlist export using strictly up to 20 verified Place IDs.
 * Never invents Place IDs; explicitly reports places skipped due to missing Place IDs
 * or exceeding the 20-place limit.
 */
export function buildGoogleMapsShortlistExport(places: SavedPlace[]): GoogleMapsShortlistResult {
  const validPlaces: SavedPlace[] = [];
  const skippedMissingPlaceId: SavedPlace[] = [];
  const seenPlaceIds = new Set<string>();

  for (const place of places) {
    if (isValidGooglePlaceId(place.googlePlaceId)) {
      const trimmedId = place.googlePlaceId.trim();
      if (!seenPlaceIds.has(trimmedId)) {
        seenPlaceIds.add(trimmedId);
        validPlaces.push({ ...place, googlePlaceId: trimmedId });
      }
    } else {
      skippedMissingPlaceId.push(place);
    }
  }

  const capped = validPlaces.slice(0, MAX_GOOGLE_MAPS_SHORTLIST_PLACE_IDS);
  const truncatedPlaces = validPlaces.slice(MAX_GOOGLE_MAPS_SHORTLIST_PLACE_IDS);

  const includedPlaces: ShortlistEntry[] = capped.map((place) => ({
    place,
    placeId: place.googlePlaceId!,
    googleMapsUrl: buildGoogleMapsPlaceUrl({
      name: place.name,
      city: place.city,
      country: place.country,
      lat: place.lat,
      lng: place.lng,
      googlePlaceId: place.googlePlaceId,
    }),
  }));

  const routeUrls: { label: string; url: string; stopCount: number }[] = [];
  if (includedPlaces.length === 1) {
    routeUrls.push({
      label: `Open ${includedPlaces[0].place.name} in Google Maps`,
      url: includedPlaces[0].googleMapsUrl,
      stopCount: 1,
    });
  } else if (includedPlaces.length >= 2) {
    for (let start = 0; start < includedPlaces.length; start += MAX_DIRECTIONS_STOPS_PER_URL) {
      const chunk = includedPlaces.slice(start, start + MAX_DIRECTIONS_STOPS_PER_URL);
      if (chunk.length === 1) {
        routeUrls.push({
          label: `Stop ${start + 1}: ${chunk[0].place.name}`,
          url: chunk[0].googleMapsUrl,
          stopCount: 1,
        });
        continue;
      }
      const origin = chunk[0];
      const dest = chunk[chunk.length - 1];
      const waypoints = chunk.slice(1, -1);

      const q = new URLSearchParams({ api: '1' });
      q.set('origin', [origin.place.name, origin.place.city].filter(Boolean).join(', '));
      q.set('origin_place_id', origin.placeId);
      q.set('destination', [dest.place.name, dest.place.city].filter(Boolean).join(', '));
      q.set('destination_place_id', dest.placeId);
      if (waypoints.length > 0) {
        q.set(
          'waypoints',
          waypoints.map((w) => [w.place.name, w.place.city].filter(Boolean).join(', ')).join('|')
        );
        q.set('waypoint_place_ids', waypoints.map((w) => w.placeId).join('|'));
      }

      const batchNum = Math.floor(start / MAX_DIRECTIONS_STOPS_PER_URL) + 1;
      const totalBatches = Math.ceil(includedPlaces.length / MAX_DIRECTIONS_STOPS_PER_URL);
      routeUrls.push({
        label:
          totalBatches === 1
            ? `Open ${chunk.length}-stop Google Maps route`
            : `Open Google Maps route part ${batchNum} of ${totalBatches} (${chunk.length} stops)`,
        url: `https://www.google.com/maps/dir/?${q.toString()}`,
        stopCount: chunk.length,
      });
    }
  }

  const markdownLines = [
    `# NomadHQ Google Maps Shortlist (${includedPlaces.length}/${MAX_GOOGLE_MAPS_SHORTLIST_PLACE_IDS} verified Place IDs)`,
    '',
    ...includedPlaces.map(
      (entry, i) =>
        `${i + 1}. **${entry.place.name}** (${entry.place.city}) — [Open in Google Maps](${entry.googleMapsUrl}) · Place ID: \`${entry.placeId}\`${
          entry.place.notes ? `\n   Notes: ${entry.place.notes}` : ''
        }`
    ),
  ];

  const shortlistCsv = [
    ['name', 'city', 'country', 'category', 'google_place_id', 'google_maps_url', 'notes'].join(','),
    ...includedPlaces.map((entry) =>
      [
        neutralizeCsvCell(entry.place.name),
        neutralizeCsvCell(entry.place.city),
        neutralizeCsvCell(entry.place.country),
        neutralizeCsvCell(entry.place.category),
        neutralizeCsvCell(entry.placeId),
        neutralizeCsvCell(entry.googleMapsUrl),
        neutralizeCsvCell(entry.place.notes),
      ].join(',')
    ),
  ].join('\n');

  return {
    includedPlaces,
    skippedMissingPlaceId,
    truncatedPlaces,
    placeIds: includedPlaces.map((e) => e.placeId),
    routeUrls,
    markdownSummary: markdownLines.join('\n'),
    shortlistCsv,
    maxAllowed: MAX_GOOGLE_MAPS_SHORTLIST_PLACE_IDS,
  };
}

/**
 * Parses incoming PWA Web Share Target parameters (`title`, `text`, `url`).
 * Supports Android/Chrome Google Maps shares where the URL is embedded inside `text`.
 * Rejects non-http(s) URL schemes and bounds input length cleanly.
 */
export function parseWebShareTargetParams(
  search: string,
  pathname = '/'
): WebShareTargetPayload | null {
  const params = new URLSearchParams(search);
  const rawTitle = (params.get('title') || '').trim().slice(0, 300);
  const rawText = (params.get('text') || '').trim().slice(0, 2048);
  const rawUrl = (params.get('url') || '').trim().slice(0, 2048);
  const isShareRoute = pathname.replace(/\/+$/, '') === '/share-target';

  if (!isShareRoute && !rawUrl && !rawText && !rawTitle) {
    return null;
  }

  // Extract first valid http(s) URL from `url` param or embedded inside `text`
  let extractedUrl = isSafeHttpUrl(rawUrl) ? rawUrl : '';
  if (!extractedUrl && rawText) {
    const match = rawText.match(/https?:\/\/[^\s"'<>]+/i);
    if (match) {
      const cleaned = match[0].replace(/[).,;!?]+$/, '');
      if (isSafeHttpUrl(cleaned)) {
        extractedUrl = cleaned;
      }
    }
  }

  if (!extractedUrl && !rawTitle && !rawText) {
    return null;
  }

  const remainingText = rawText
    .replace(extractedUrl, '')
    .replace(/\s+/g, ' ')
    .trim();

  const parsedLink = extractedUrl ? parseExternalLink(extractedUrl) : null;
  const gmapsMeta = extractedUrl ? extractGoogleMapsMetadataFromUrl(extractedUrl) : {};

  const suggestedName =
    rawTitle ||
    parsedLink?.suggestedName ||
    gmapsMeta.suggestedName ||
    (remainingText && remainingText.length <= 80 ? remainingText : '');

  const notes =
    remainingText && remainingText !== suggestedName ? remainingText : '';

  return {
    title: rawTitle,
    url: extractedUrl,
    notes,
    rawText,
    platform: parsedLink?.valid ? parsedLink.platform : undefined,
    suggestedName,
    suggestedCategory: parsedLink?.valid
      ? parsedLink.suggestedCategory
      : suggestPlaceCategory(`${rawTitle} ${remainingText}`),
    suggestedCity: parsedLink?.suggestedCity,
    suggestedCountry: parsedLink?.suggestedCountry,
    lat: parsedLink?.lat ?? gmapsMeta.lat,
    lng: parsedLink?.lng ?? gmapsMeta.lng,
    googlePlaceId: gmapsMeta.googlePlaceId,
  };
}
