import type { BookingProviderName, PlaceCategory, SavedPlace } from '../types/nomad';

export interface ParsedLinkResult {
  valid: boolean;
  originalUrl: string;
  platform: BookingProviderName;
  suggestedName: string;
  suggestedCategory: PlaceCategory;
  suggestedCity?: string;
  suggestedCountry?: string;
  externalId?: string;
  lat?: number;
  lng?: number;
  extractionNote: string;
}

const KNOWN_CITY_PATTERNS: { pattern: RegExp; city: string; country: string }[] = [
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
];

export function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function titleCaseSlug(slug: string): string {
  return decodeURIComponent(slug)
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[-_+]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Extracts permitted, publicly visible URL structure metadata without inventing
 * unavailable details or bypassing site access controls.
 */
export function parseExternalLink(rawUrl: string): ParsedLinkResult {
  const trimmed = rawUrl.trim();
  if (!isSafeHttpUrl(trimmed)) {
    return {
      valid: false,
      originalUrl: trimmed,
      platform: 'Other',
      suggestedName: '',
      suggestedCategory: 'custom',
      extractionNote: 'Please enter a valid http:// or https:// link.',
    };
  }

  const url = new URL(trimmed);
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const fullDecoded = decodeURIComponent(url.pathname + ' ' + url.search);

  let platform: BookingProviderName = 'Direct Website';
  let suggestedCategory: PlaceCategory = 'custom';
  let suggestedName = '';
  let externalId: string | undefined;
  let lat: number | undefined;
  let lng: number | undefined;
  let extractionNote = 'Extracted available URL structure. Confirm or complete missing details below.';

  // Detect platform
  if (host.includes('google.') && url.pathname.includes('/maps/d/')) {
    platform = 'Google My Maps';
    externalId = url.searchParams.get('mid') || undefined;
    extractionNote = 'Detected Google My Maps link. For full collections, export as KML/KMZ and import in Saved Places.';
  } else if (host.includes('google.') && (url.pathname.includes('/maps') || host === 'maps.app.goo.gl')) {
    platform = 'Google Maps';
    const placeMatch = url.pathname.match(/\/maps\/place\/([^/]+)/);
    if (placeMatch) {
      suggestedName = titleCaseSlug(placeMatch[1]);
    }
    const pinCoordMatch = trimmed.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
    if (pinCoordMatch) {
      lat = Number(pinCoordMatch[1]);
      lng = Number(pinCoordMatch[2]);
    } else {
      const coordMatch = url.pathname.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
      if (coordMatch) {
        lat = Number(coordMatch[1]);
        lng = Number(coordMatch[2]);
      }
    }
    const qParam = url.searchParams.get('q') || url.searchParams.get('query');
    if (!suggestedName && qParam && !/^-?\d+\.\d+\s*,\s*-?\d+\.\d+$/.test(qParam.trim())) {
      suggestedName = qParam.replace(/\+/g, ' ');
    }
    const rawPlaceId =
      url.searchParams.get('query_place_id') || url.searchParams.get('place_id') || undefined;
    externalId =
      rawPlaceId && /^[A-Za-z0-9_-]{10,200}$/.test(rawPlaceId.trim())
        ? rawPlaceId.trim()
        : undefined;
    if (host === 'maps.app.goo.gl') {
      extractionNote =
        'Short Google Maps share link detected. NomadHQ does not follow short links from the server; confirm the place name or use Google Places Search to verify exact details.';
    }
  } else if (host.includes('booking.com')) {
    platform = 'Booking.com';
    suggestedCategory = 'apartment';
    const hotelMatch = url.pathname.match(/\/hotel\/[a-z]{2}\/([^/.]+)/i);
    if (hotelMatch) {
      externalId = hotelMatch[1];
      suggestedName = titleCaseSlug(hotelMatch[1]);
      if (/hotel|resort|inn/i.test(suggestedName)) suggestedCategory = 'hotel';
      else if (/hostel/i.test(suggestedName)) suggestedCategory = 'hostel';
    }
  } else if (host.includes('hostelworld.com')) {
    platform = 'Hostelworld';
    suggestedCategory = 'hostel';
    const segments = url.pathname.split('/').filter(Boolean);
    const idSeg = segments.find((s) => /^\d{4,}$/.test(s));
    if (idSeg) externalId = idSeg;
    const nameSeg = segments.find((s) => s.length > 4 && !/^(pwa|hosteldetails\.php|st|hostels)$/i.test(s) && !/^\d+$/.test(s));
    if (nameSeg) suggestedName = titleCaseSlug(nameSeg);
  } else if (host.includes('airbnb.')) {
    platform = 'Airbnb';
    suggestedCategory = 'apartment';
    const roomMatch = url.pathname.match(/\/rooms\/(\d+)/);
    if (roomMatch) {
      externalId = roomMatch[1];
      suggestedName = `Airbnb Listing #${roomMatch[1]}`;
    }
  } else if (host.includes('agoda.com')) {
    platform = 'Agoda';
    suggestedCategory = 'hotel';
    const segs = url.pathname.split('/').filter(Boolean);
    if (segs[0]) {
      externalId = segs[0];
      suggestedName = titleCaseSlug(segs[0]);
      if (/apartment|condo|studio|residence/i.test(suggestedName)) suggestedCategory = 'apartment';
    }
  } else if (host.includes('trip.com')) {
    platform = 'Trip.com';
    suggestedCategory = 'hotel';
    externalId = url.searchParams.get('hotelId') || undefined;
  } else if (host.includes('tripadvisor.')) {
    platform = 'Tripadvisor';
    suggestedCategory = 'restaurant';
    const revMatch = url.pathname.match(/-Reviews-([^-]+)-/);
    if (revMatch) suggestedName = titleCaseSlug(revMatch[1]);
  } else if (host.includes('reddit.com')) {
    platform = 'Reddit';
    const segs = url.pathname.split('/').filter(Boolean);
    const titleSeg = segs[segs.length - 1];
    if (titleSeg && titleSeg.length > 4) suggestedName = titleCaseSlug(titleSeg);
  } else if (host.includes('instagram.com')) {
    platform = 'Instagram';
    extractionNote = 'Instagram links require manual place details (login-protected metadata is not scraped).';
  } else if (host.includes('tiktok.com')) {
    platform = 'TikTok';
    extractionNote = 'TikTok links require manual place details (metadata is not scraped).';
  } else if (host.includes('youtube.com') || host.includes('youtu.be')) {
    platform = 'YouTube';
    externalId = url.searchParams.get('v') || url.pathname.slice(1) || undefined;
  } else {
    platform = 'Direct Website';
    const cleanHost = host.split('.')[0];
    suggestedName = titleCaseSlug(cleanHost);
  }

  // Refine category from keywords in name/URL
  const combined = `${suggestedName} ${fullDecoded}`.toLowerCase();
  if (/cowork|co-work|workspace|punspace|yellow/i.test(combined)) suggestedCategory = 'coworking';
  else if (/coliv|co-liv|alt_chiangmai|hub53/i.test(combined)) suggestedCategory = 'coliving';
  else if (/gym|fitness|crossfit|barbell|jetts|muscle/i.test(combined)) suggestedCategory = 'gym';
  else if (/yoga|pilates/i.test(combined)) suggestedCategory = 'yoga_studio';
  else if (/cafe|coffee|roast/i.test(combined)) suggestedCategory = 'cafe';
  else if (/hospital|clinic/i.test(combined)) suggestedCategory = 'hospital';
  else if (/supermarket|market|rimping|tops/i.test(combined)) suggestedCategory = 'supermarket';
  else if (/beach/i.test(combined)) suggestedCategory = 'beach';
  else if (/trail|hike|mountain|doi\s/i.test(combined)) suggestedCategory = 'hiking_trail';

  let suggestedCity: string | undefined;
  let suggestedCountry: string | undefined;
  for (const item of KNOWN_CITY_PATTERNS) {
    if (item.pattern.test(fullDecoded)) {
      suggestedCity = item.city;
      suggestedCountry = item.country;
      break;
    }
  }

  return {
    valid: true,
    originalUrl: trimmed,
    platform,
    suggestedName,
    suggestedCategory,
    suggestedCity,
    suggestedCountry,
    externalId,
    lat,
    lng,
    extractionNote,
  };
}

/**
 * Haversine distance in kilometres between two lat/lng coordinates.
 */
export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function estimateTravelTimes(distanceKm: number): {
  distanceKm: number;
  walkingMinutes: number;
  drivingMinutes: number;
  transitMinutes: number;
} {
  // Street routing multiplier ~1.25x straight line
  const streetKm = distanceKm * 1.25;
  const walkingMinutes = Math.max(1, Math.round((streetKm / 4.8) * 60));
  const drivingMinutes = Math.max(2, Math.round((streetKm / 26) * 60));
  const transitMinutes = Math.max(4, Math.round((streetKm / 16) * 60 + 5));
  return {
    distanceKm: Math.round(distanceKm * 100) / 100,
    walkingMinutes,
    drivingMinutes,
    transitMinutes,
  };
}

/**
 * Checks if a candidate place appears to duplicate an existing saved place.
 */
export function findPotentialDuplicates(
  candidate: { name: string; city?: string; url?: string; lat?: number; lng?: number },
  existing: SavedPlace[]
): SavedPlace[] {
  const normName = candidate.name.trim().toLowerCase();
  const normUrl = candidate.url?.trim().toLowerCase();

  return existing.filter((p) => {
    if (normUrl && p.providerLinks.some((l) => l.url.trim().toLowerCase() === normUrl)) {
      return true;
    }
    if (
      normName.length >= 3 &&
      p.name.trim().toLowerCase() === normName &&
      (!candidate.city || p.city.toLowerCase() === candidate.city.toLowerCase())
    ) {
      return true;
    }
    if (
      candidate.lat !== undefined &&
      candidate.lng !== undefined &&
      p.lat !== undefined &&
      p.lng !== undefined &&
      haversineDistanceKm(candidate.lat, candidate.lng, p.lat, p.lng) < 0.05 &&
      normName.length >= 3 &&
      p.name.toLowerCase().includes(normName.slice(0, 5))
    ) {
      return true;
    }
    return false;
  });
}

/**
 * Returns true only when both latitude and longitude are finite numbers.
 * Never treats 0 as missing (important for equatorial/prime-meridian locations).
 */
export function hasValidCoordinates(
  place: Pick<SavedPlace, 'lat' | 'lng'> | null | undefined
): boolean {
  return (
    place !== null &&
    place !== undefined &&
    typeof place.lat === 'number' &&
    Number.isFinite(place.lat) &&
    typeof place.lng === 'number' &&
    Number.isFinite(place.lng)
  );
}

/**
 * Attaches an external provider link to an existing SavedPlace without creating a
 * duplicate record or duplicating an already-saved URL.
 */
export function attachProviderLinkToPlace(
  existing: SavedPlace,
  link: {
    provider: BookingProviderName;
    url: string;
    externalId?: string;
    quotedPrice?: number;
    currency?: SavedPlace['priceCurrency'];
    frequency?: SavedPlace['pricingFrequency'];
    note?: string;
  },
  nowIso: string = new Date().toISOString()
): { updated: SavedPlace; added: boolean } {
  const trimmedUrl = link.url.trim();
  if (!trimmedUrl || !isSafeHttpUrl(trimmedUrl)) {
    return { updated: existing, added: false };
  }

  const normUrl = trimmedUrl.toLowerCase();
  const alreadyPresent = existing.providerLinks.some(
    (l) => l.url.trim().toLowerCase() === normUrl
  );
  if (alreadyPresent) {
    return { updated: existing, added: false };
  }

  const nextLink = {
    id: `link-${Date.now()}-${existing.providerLinks.length + 1}`,
    provider: link.provider,
    url: trimmedUrl,
    externalId: link.externalId,
    quotedPrice: link.quotedPrice,
    currency: link.currency,
    frequency: link.frequency,
    note: link.note,
  };

  return {
    added: true,
    updated: {
      ...existing,
      website: existing.website || trimmedUrl,
      providerLinks: [...existing.providerLinks, nextLink],
      updatedAt: nowIso,
    },
  };
}

export interface ImportedGeoPoint {
  name: string;
  description: string;
  category: PlaceCategory;
  city: string;
  country: string;
  lat?: number;
  lng?: number;
  isDuplicate: boolean;
}

export function parseGeoJSONString(content: string, existing: SavedPlace[]): ImportedGeoPoint[] {
  const parsed = JSON.parse(content);
  const features = Array.isArray(parsed.features) ? parsed.features : [];
  return features
    .filter((f: { geometry?: { type?: string } }) => f?.geometry?.type === 'Point')
    .map((f: { properties?: Record<string, unknown>; geometry: { coordinates: number[] } }) => {
      const props = f.properties || {};
      const name = String(props.name || props.title || 'Unnamed Place');
      const description = String(props.description || props.notes || '');
      const [lng, lat] = f.geometry.coordinates || [];
      const city = String(props.city || inferCityFromText(`${name} ${description}`)?.city || 'Chiang Mai');
      const country = String(props.country || inferCityFromText(`${name} ${description}`)?.country || 'Thailand');
      const category = inferCategoryFromText(`${name} ${description} ${String(props.category || '')}`);
      const isDuplicate = findPotentialDuplicates({ name, city, lat, lng }, existing).length > 0;
      return { name, description, category, city, country, lat, lng, isDuplicate };
    });
}

export function parseKMLString(xmlText: string, existing: SavedPlace[]): ImportedGeoPoint[] {
  const results: ImportedGeoPoint[] = [];
  const placemarkRegex = /<Placemark\b[^>]*>([\s\S]*?)<\/Placemark>/gi;
  let match: RegExpExecArray | null;
  while ((match = placemarkRegex.exec(xmlText)) !== null) {
    const block = match[1];
    const nameMatch = block.match(/<name[^>]*>([\s\S]*?)<\/name>/i);
    const descMatch = block.match(/<description[^>]*>([\s\S]*?)<\/description>/i);
    const coordMatch = block.match(/<coordinates[^>]*>([\s\S]*?)<\/coordinates>/i);
    const stripCdata = (s: string) =>
      s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '').trim();

    const name = nameMatch ? stripCdata(nameMatch[1]) : 'Unnamed Marker';
    const description = descMatch ? stripCdata(descMatch[1]) : '';
    let lat: number | undefined;
    let lng: number | undefined;
    if (coordMatch) {
      const parts = coordMatch[1].trim().split(/[\s,]+/).map(Number);
      if (parts.length >= 2 && !Number.isNaN(parts[0]) && !Number.isNaN(parts[1])) {
        lng = parts[0];
        lat = parts[1];
      }
    }
    const inferred = inferCityFromText(`${name} ${description}`);
    const city = inferred?.city || 'Chiang Mai';
    const country = inferred?.country || 'Thailand';
    const category = inferCategoryFromText(`${name} ${description}`);
    const isDuplicate = findPotentialDuplicates({ name, city, lat, lng }, existing).length > 0;
    results.push({ name, description, category, city, country, lat, lng, isDuplicate });
  }
  return results;
}

export function parseCSVPlacesString(csvText: string, existing: SavedPlace[]): ImportedGeoPoint[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const splitRow = (row: string) => {
    const cols: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < row.length; i++) {
      const ch = row[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        cols.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cols.push(current.trim());
    return cols;
  };

  const headers = splitRow(lines[0]).map((h) => h.toLowerCase());
  const idx = (names: string[]) => headers.findIndex((h) => names.includes(h));
  const nameIdx = idx(['name', 'title', 'place']);
  const descIdx = idx(['description', 'notes', 'note']);
  const cityIdx = idx(['city']);
  const countryIdx = idx(['country']);
  const catIdx = idx(['category', 'type']);
  const latIdx = idx(['lat', 'latitude']);
  const lngIdx = idx(['lng', 'lon', 'longitude']);

  return lines.slice(1).map((line) => {
    const cols = splitRow(line);
    const name = (nameIdx >= 0 ? cols[nameIdx] : cols[0]) || 'Imported Place';
    const description = descIdx >= 0 ? cols[descIdx] || '' : '';
    const inferred = inferCityFromText(`${name} ${description}`);
    const city = (cityIdx >= 0 && cols[cityIdx]) || inferred?.city || 'Chiang Mai';
    const country = (countryIdx >= 0 && cols[countryIdx]) || inferred?.country || 'Thailand';
    const category = inferCategoryFromText(`${catIdx >= 0 ? cols[catIdx] : ''} ${name} ${description}`);
    const latVal = latIdx >= 0 && cols[latIdx] ? Number(cols[latIdx]) : undefined;
    const lngVal = lngIdx >= 0 && cols[lngIdx] ? Number(cols[lngIdx]) : undefined;
    const lat = latVal !== undefined && !Number.isNaN(latVal) ? latVal : undefined;
    const lng = lngVal !== undefined && !Number.isNaN(lngVal) ? lngVal : undefined;
    const isDuplicate = findPotentialDuplicates({ name, city, lat, lng }, existing).length > 0;
    return { name, description, category, city, country, lat, lng, isDuplicate };
  });
}

function inferCityFromText(text: string): { city: string; country: string } | undefined {
  for (const item of KNOWN_CITY_PATTERNS) {
    if (item.pattern.test(text)) return { city: item.city, country: item.country };
  }
  return undefined;
}

function inferCategoryFromText(text: string): PlaceCategory {
  const t = text.toLowerCase();
  if (/cowork|workspace/.test(t)) return 'coworking';
  if (/coliv/.test(t)) return 'coliving';
  if (/apartment|condo|flat|studio/.test(t)) return 'apartment';
  if (/hostel/.test(t)) return 'hostel';
  if (/hotel|resort/.test(t)) return 'hotel';
  if (/gym|fitness|barbell|crossfit/.test(t)) return 'gym';
  if (/pool|swim/.test(t)) return 'swimming_pool';
  if (/yoga/.test(t)) return 'yoga_studio';
  if (/cafe|café|coffee/.test(t)) return 'cafe';
  if (/restaurant|dining|food/.test(t)) return 'restaurant';
  if (/supermarket|grocery|market/.test(t)) return 'supermarket';
  if (/pharmacy/.test(t)) return 'pharmacy';
  if (/hospital|clinic/.test(t)) return 'hospital';
  if (/laundry/.test(t)) return 'laundry';
  if (/beach/.test(t)) return 'beach';
  if (/hike|trail/.test(t)) return 'hiking_trail';
  return 'custom';
}

export function exportPlacesToGeoJSON(places: SavedPlace[]): string {
  const geo = {
    type: 'FeatureCollection',
    features: places
      .filter((p) => p.lat !== undefined && p.lng !== undefined)
      .map((p) => ({
        type: 'Feature',
        properties: {
          id: p.id,
          name: p.name,
          category: p.category,
          city: p.city,
          country: p.country,
          status: p.status,
          notes: p.notes,
          price: p.price,
          currency: p.priceCurrency,
        },
        geometry: {
          type: 'Point',
          coordinates: [p.lng, p.lat],
        },
      })),
  };
  return JSON.stringify(geo, null, 2);
}

export function exportPlacesToKML(places: SavedPlace[], title = 'NomadHQ Export'): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const placemarks = places
    .filter((p) => p.lat !== undefined && p.lng !== undefined)
    .map(
      (p) => `    <Placemark>
      <name>${esc(p.name)}</name>
      <description>${esc(`[${p.category}] ${p.city}, ${p.country}${p.notes ? ' — ' + p.notes : ''}`)}</description>
      <Point><coordinates>${p.lng},${p.lat},0</coordinates></Point>
    </Placemark>`
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>${esc(title)}</name>
${placemarks}
  </Document>
</kml>`;
}

export function exportPlacesToCSV(places: SavedPlace[]): string {
  const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const header = ['name', 'category', 'city', 'country', 'neighbourhood', 'status', 'price', 'currency', 'frequency', 'lat', 'lng', 'notes'];
  const rows = places.map((p) =>
    [
      q(p.name),
      q(p.category),
      q(p.city),
      q(p.country),
      q(p.neighbourhood || ''),
      q(p.status),
      q(p.price ?? ''),
      q(p.priceCurrency),
      q(p.pricingFrequency),
      q(p.lat ?? ''),
      q(p.lng ?? ''),
      q(p.notes),
    ].join(',')
  );
  return [header.join(','), ...rows].join('\n');
}
