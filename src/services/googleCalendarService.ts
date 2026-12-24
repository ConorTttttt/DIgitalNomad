import type { Trip } from '../types/nomad';

export const GOOGLE_CALENDAR_EVENTS_ENDPOINT =
  'https://www.googleapis.com/calendar/v3/calendars/primary/events';

const CALENDAR_CACHE_STORAGE_KEY = 'nomadhq_google_calendar_cache_v1';
const REQUEST_TIMEOUT_MS = 10000;

export class GoogleCalendarUnauthorizedError extends Error {
  readonly status = 401;
  readonly isUnauthorized = true;

  constructor(message = 'Your Google Calendar session has expired. Please reconnect to continue.') {
    super(message);
    this.name = 'GoogleCalendarUnauthorizedError';
  }
}

export interface GoogleCalendarEventDateTime {
  date?: string; // YYYY-MM-DD (all-day; end.date is exclusive per Google Calendar spec)
  dateTime?: string; // RFC3339 timestamp
  timeZone?: string;
}

export interface GoogleCalendarEvent {
  id: string;
  summary: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  status?: string;
  start: GoogleCalendarEventDateTime;
  end: GoogleCalendarEventDateTime;
  extendedProperties?: {
    private?: Record<string, string>;
  };
}

export interface CreateCalendarEventInput {
  summary: string;
  description?: string;
  location?: string;
  allDay: boolean;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD (inclusive for UI; converted to exclusive +1d for Google Calendar all-day)
  startTime?: string; // HH:mm
  endTime?: string; // HH:mm
  timeZone?: string;
  nomadTripId?: string;
  nomadStayId?: string;
}

export interface CalendarRequestOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

function getFetch(fetchImpl?: typeof fetch): typeof fetch {
  const impl = fetchImpl ?? (typeof fetch !== 'undefined' ? fetch : undefined);
  if (!impl) {
    throw new Error('Fetch API is unavailable in this environment.');
  }
  return impl;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  options: CalendarRequestOptions = {}
): Promise<Response> {
  const fetchImpl = getFetch(options.fetchImpl);
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Google Calendar request timed out. Please check your connection and try again.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Adds a number of calendar days to a YYYY-MM-DD date string using UTC arithmetic
 * (avoids local DST drift when computing RFC 5545 / Google Calendar exclusive end dates).
 */
export function addDaysToIsoDate(isoDate: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const d = new Date(Date.UTC(year, month, day + days));
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

/**
 * Validates external URLs returned by Google Calendar so only https:// links
 * can be rendered as clickable anchors.
 */
export function sanitizeExternalCalendarUrl(url?: string): string | null {
  if (!url || typeof url !== 'string') return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function parseErrorBody(rawText: string, status: number): string {
  try {
    const parsed = JSON.parse(rawText) as { error?: { message?: string } };
    if (parsed?.error?.message) {
      return parsed.error.message;
    }
  } catch {
    // Non-JSON response
  }
  return `Google Calendar request failed (HTTP ${status}).`;
}

/**
 * Lists events from the user's primary Google Calendar within [timeMin, timeMax].
 */
export async function listCalendarEvents(
  accessToken: string,
  timeMin: string,
  timeMax: string,
  options: CalendarRequestOptions = {}
): Promise<GoogleCalendarEvent[]> {
  if (!accessToken) {
    throw new GoogleCalendarUnauthorizedError();
  }

  const params = new URLSearchParams({
    timeMin,
    timeMax,
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '250',
  });

  const response = await fetchWithTimeout(
    `${GOOGLE_CALENDAR_EVENTS_ENDPOINT}?${params.toString()}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
    },
    options
  );

  if (response.status === 401) {
    throw new GoogleCalendarUnauthorizedError();
  }

  if (!response.ok) {
    const raw = await response.text().catch(() => '');
    throw new Error(parseErrorBody(raw, response.status));
  }

  const payload = (await response.json()) as { items?: unknown[] };
  if (!Array.isArray(payload.items)) return [];

  return payload.items
    .filter((item): item is GoogleCalendarEvent => {
      if (!item || typeof item !== 'object') return false;
      const ev = item as Partial<GoogleCalendarEvent>;
      return Boolean(ev.id && ev.start && ev.end && ev.status !== 'cancelled');
    })
    .map((ev) => ({
      id: ev.id,
      summary: ev.summary || '(Untitled event)',
      description: ev.description,
      location: ev.location,
      htmlLink: sanitizeExternalCalendarUrl(ev.htmlLink) || undefined,
      status: ev.status,
      start: ev.start,
      end: ev.end,
      extendedProperties: ev.extendedProperties,
    }));
}

/**
 * Creates a new event in the user's primary Google Calendar.
 * Converts inclusive all-day end dates into Google Calendar's exclusive end.date (+1 day)
 * and attaches private extended properties when pushing NomadHQ trips for duplicate prevention.
 */
export async function createCalendarEvent(
  accessToken: string,
  input: CreateCalendarEventInput,
  options: CalendarRequestOptions = {}
): Promise<GoogleCalendarEvent> {
  if (!accessToken) {
    throw new GoogleCalendarUnauthorizedError();
  }

  const summary = input.summary.trim();
  if (!summary) {
    throw new Error('Event title is required.');
  }

  const tz =
    input.timeZone ||
    (typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'UTC') ||
    'UTC';

  const start: GoogleCalendarEventDateTime = input.allDay
    ? { date: input.startDate }
    : {
        dateTime: buildRfc3339LocalDateTime(input.startDate, input.startTime || '09:00'),
        timeZone: tz,
      };

  const endDateNormalized =
    input.endDate && input.endDate >= input.startDate ? input.endDate : input.startDate;

  const end: GoogleCalendarEventDateTime = input.allDay
    ? { date: addDaysToIsoDate(endDateNormalized, 1) }
    : {
        dateTime: buildRfc3339LocalDateTime(endDateNormalized, input.endTime || '10:00'),
        timeZone: tz,
      };

  const privateProps: Record<string, string> = {};
  if (input.nomadTripId) privateProps.nomadTripId = input.nomadTripId;
  if (input.nomadStayId) privateProps.nomadStayId = input.nomadStayId;

  const body: Record<string, unknown> = {
    summary,
    start,
    end,
  };
  if (input.location?.trim()) body.location = input.location.trim();
  if (input.description?.trim()) body.description = input.description.trim();
  if (Object.keys(privateProps).length > 0) {
    body.extendedProperties = { private: privateProps };
  }

  const response = await fetchWithTimeout(
    GOOGLE_CALENDAR_EVENTS_ENDPOINT,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
    },
    options
  );

  if (response.status === 401) {
    throw new GoogleCalendarUnauthorizedError();
  }

  if (!response.ok) {
    const raw = await response.text().catch(() => '');
    throw new Error(parseErrorBody(raw, response.status));
  }

  const created = (await response.json()) as GoogleCalendarEvent;
  return {
    ...created,
    summary: created.summary || summary,
    htmlLink: sanitizeExternalCalendarUrl(created.htmlLink) || undefined,
  };
}

/**
 * Deletes an event from the user's primary Google Calendar by ID.
 */
export async function deleteCalendarEvent(
  accessToken: string,
  eventId: string,
  options: CalendarRequestOptions = {}
): Promise<void> {
  if (!accessToken) {
    throw new GoogleCalendarUnauthorizedError();
  }
  const trimmedId = eventId.trim();
  if (!trimmedId) {
    throw new Error('Calendar event ID is required.');
  }

  const response = await fetchWithTimeout(
    `${GOOGLE_CALENDAR_EVENTS_ENDPOINT}/${encodeURIComponent(trimmedId)}`,
    {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
    options
  );

  if (response.status === 401) {
    throw new GoogleCalendarUnauthorizedError();
  }

  if (!response.ok && response.status !== 204 && response.status !== 410) {
    const raw = await response.text().catch(() => '');
    throw new Error(parseErrorBody(raw, response.status));
  }
}

function buildRfc3339LocalDateTime(isoDate: string, hhmm: string): string {
  const safeTime = /^\d{2}:\d{2}$/.test(hhmm) ? hhmm : '09:00';
  return `${isoDate}T${safeTime}:00`;
}

/**
 * Extracts already-synced NomadHQ trip and stay IDs from Google Calendar events
 * using both `extendedProperties.private` and fallback description tags to prevent duplicates.
 */
export function findExistingSyncedEventIds(events: GoogleCalendarEvent[]): {
  tripIds: Set<string>;
  stayIds: Set<string>;
} {
  const tripIds = new Set<string>();
  const stayIds = new Set<string>();

  for (const ev of events) {
    const priv = ev.extendedProperties?.private;
    if (priv?.nomadTripId) tripIds.add(priv.nomadTripId);
    if (priv?.nomadStayId) stayIds.add(priv.nomadStayId);

    if (ev.description) {
      const tripMatch = /\[nomadTripId:([^\]]+)\]/.exec(ev.description);
      if (tripMatch?.[1]) tripIds.add(tripMatch[1].trim());
      const stayMatch = /\[nomadStayId:([^\]]+)\]/.exec(ev.description);
      if (stayMatch?.[1]) stayIds.add(stayMatch[1].trim());
    }
  }

  return { tripIds, stayIds };
}

/**
 * Converts a NomadHQ Trip's stays into Google Calendar event payloads while
 * automatically skipping any stay already present in the user's Google Calendar.
 */
export function buildTripStayCalendarInputs(
  trip: Trip,
  existingEvents: GoogleCalendarEvent[]
): {
  toCreate: CreateCalendarEventInput[];
  alreadySyncedCount: number;
} {
  const { stayIds } = findExistingSyncedEventIds(existingEvents);
  const toCreate: CreateCalendarEventInput[] = [];
  let alreadySyncedCount = 0;

  for (const stay of trip.stays) {
    if (stayIds.has(stay.id)) {
      alreadySyncedCount += 1;
      continue;
    }

    const descriptionLines = [
      `NomadHQ Trip: ${trip.name}`,
      trip.description ? trip.description : null,
      `Destination: ${stay.city}, ${stay.country}`,
      `Visa status: ${stay.visaStatus.replace(/_/g, ' ')}`,
      stay.notes ? `Notes: ${stay.notes}` : null,
      `[nomadTripId:${trip.id}] [nomadStayId:${stay.id}]`,
    ].filter(Boolean);

    toCreate.push({
      summary: `${stay.city}, ${stay.country} — ${trip.name}`,
      location: `${stay.city}, ${stay.country}`,
      description: descriptionLines.join('\n'),
      allDay: true,
      startDate: stay.arrivalDate,
      endDate: stay.departureDate,
      nomadTripId: trip.id,
      nomadStayId: stay.id,
    });
  }

  return { toCreate, alreadySyncedCount };
}

/**
 * Extracts normalized YYYY-MM-DD start and inclusive end dates for rendering any
 * Google Calendar event on a month or agenda calendar grid.
 */
export function getGoogleEventDateRange(ev: GoogleCalendarEvent): {
  startDate: string;
  endDateInclusive: string;
  isAllDay: boolean;
  startTimeLabel: string;
} {
  if (ev.start.date) {
    const startDate = ev.start.date.slice(0, 10);
    const rawEnd = ev.end.date ? ev.end.date.slice(0, 10) : startDate;
    // Google Calendar all-day end.date is exclusive; convert to inclusive for UI rendering
    const inclusive = rawEnd > startDate ? addDaysToIsoDate(rawEnd, -1) : startDate;
    return {
      startDate,
      endDateInclusive: inclusive,
      isAllDay: true,
      startTimeLabel: 'All day',
    };
  }

  const startDt = ev.start.dateTime || '';
  const endDt = ev.end.dateTime || startDt;
  const startDate = startDt.slice(0, 10);
  const endDate = endDt.slice(0, 10) || startDate;
  const timeMatch = /T(\d{2}:\d{2})/.exec(startDt);
  const endTimeMatch = /T(\d{2}:\d{2})/.exec(endDt);
  const startTimeLabel = timeMatch
    ? endTimeMatch && endDate === startDate
      ? `${timeMatch[1]}–${endTimeMatch[1]}`
      : timeMatch[1]
    : 'Timed';

  return {
    startDate,
    endDateInclusive: endDate >= startDate ? endDate : startDate,
    isAllDay: false,
    startTimeLabel,
  };
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function toIcsBasicDate(isoDate: string): string {
  return isoDate.replace(/-/g, '').slice(0, 8);
}

function toIcsUtcStamp(date: Date = new Date()): string {
  return date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
}

/**
 * Generates a valid RFC 5545 `.ics` calendar file containing all local NomadHQ
 * trip stays (and optionally any cached Google Calendar events) for offline export.
 */
export function exportCalendarToICS(
  trips: Trip[],
  googleEvents: GoogleCalendarEvent[] = [],
  now: Date = new Date()
): string {
  const dtStamp = toIcsUtcStamp(now);
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//NomadHQ//Travel & Lifestyle Planner//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:NomadHQ Schedule',
  ];

  const syncedStayIds = new Set<string>();

  for (const trip of trips) {
    for (const stay of trip.stays) {
      syncedStayIds.add(stay.id);
      const startBasic = toIcsBasicDate(stay.arrivalDate);
      const endExclusive = toIcsBasicDate(addDaysToIsoDate(stay.departureDate, 1));
      const description = [
        `NomadHQ Trip: ${trip.name}`,
        trip.description || '',
        `Visa status: ${stay.visaStatus.replace(/_/g, ' ')}`,
        stay.notes || '',
      ]
        .filter(Boolean)
        .join('\n');

      lines.push(
        'BEGIN:VEVENT',
        `UID:nomadhq-stay-${stay.id}@nomadhq.local`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART;VALUE=DATE:${startBasic}`,
        `DTEND;VALUE=DATE:${endExclusive}`,
        `SUMMARY:${escapeIcsText(`${stay.city}, ${stay.country} — ${trip.name}`)}`,
        `LOCATION:${escapeIcsText(`${stay.city}, ${stay.country}`)}`,
        `DESCRIPTION:${escapeIcsText(description)}`,
        'END:VEVENT'
      );
    }
  }

  for (const ev of googleEvents) {
    const stayId = ev.extendedProperties?.private?.nomadStayId;
    if (stayId && syncedStayIds.has(stayId)) continue;

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:gcal-${ev.id}@nomadhq.local`);
    lines.push(`DTSTAMP:${dtStamp}`);
    if (ev.start.date) {
      const startBasic = toIcsBasicDate(ev.start.date);
      const endBasic = toIcsBasicDate(ev.end.date || addDaysToIsoDate(ev.start.date, 1));
      lines.push(`DTSTART;VALUE=DATE:${startBasic}`);
      lines.push(`DTEND;VALUE=DATE:${endBasic}`);
    } else if (ev.start.dateTime) {
      const startUtc = toIcsUtcStamp(new Date(ev.start.dateTime));
      const endUtc = toIcsUtcStamp(new Date(ev.end.dateTime || ev.start.dateTime));
      lines.push(`DTSTART:${startUtc}`);
      lines.push(`DTEND:${endUtc}`);
    }
    lines.push(`SUMMARY:${escapeIcsText(ev.summary)}`);
    if (ev.location) lines.push(`LOCATION:${escapeIcsText(ev.location)}`);
    if (ev.description) lines.push(`DESCRIPTION:${escapeIcsText(ev.description)}`);
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

/**
 * Local-only cache for synced Google Calendar events (stored strictly in localStorage,
 * never written to Cloud Firestore).
 */
export function loadCachedGoogleCalendarEvents(): {
  events: GoogleCalendarEvent[];
  cachedAt: string | null;
} {
  if (typeof window === 'undefined') return { events: [], cachedAt: null };
  try {
    const raw = window.localStorage.getItem(CALENDAR_CACHE_STORAGE_KEY);
    if (!raw) return { events: [], cachedAt: null };
    const parsed = JSON.parse(raw) as {
      events?: GoogleCalendarEvent[];
      cachedAt?: string;
    };
    return {
      events: Array.isArray(parsed.events) ? parsed.events : [],
      cachedAt: typeof parsed.cachedAt === 'string' ? parsed.cachedAt : null,
    };
  } catch {
    return { events: [], cachedAt: null };
  }
}

export function saveCachedGoogleCalendarEvents(events: GoogleCalendarEvent[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      CALENDAR_CACHE_STORAGE_KEY,
      JSON.stringify({
        cachedAt: new Date().toISOString(),
        events,
      })
    );
  } catch {
    // Ignore localStorage quota errors
  }
}

export function clearCachedGoogleCalendarEvents(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(CALENDAR_CACHE_STORAGE_KEY);
  } catch {
    // Ignore storage restrictions
  }
}
