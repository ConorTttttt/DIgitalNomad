import test from 'node:test';
import assert from 'node:assert/strict';
import type { Trip } from '../types/nomad';
import {
  addDaysToIsoDate,
  buildTripStayCalendarInputs,
  createCalendarEvent,
  deleteCalendarEvent,
  exportCalendarToICS,
  getGoogleEventDateRange,
  GoogleCalendarUnauthorizedError,
  listCalendarEvents,
  sanitizeExternalCalendarUrl,
  type GoogleCalendarEvent,
} from './googleCalendarService';

function makeMockTrip(): Trip {
  return {
    id: 'trip-se-asia',
    name: 'Southeast Asia Winter, 2027',
    description: 'Remote work loop; warm weather\nfast fibre',
    stays: [
      {
        id: 'stay-cnx',
        destinationId: 'chiang-mai',
        country: 'Thailand',
        city: 'Chiang Mai',
        arrivalDate: '2027-01-10',
        departureDate: '2027-02-09',
        visaStatus: 'visa_free_confirmed',
        transportBooked: true,
        notes: 'Nimman base, check coworking pass',
        checklist: [],
      },
      {
        id: 'stay-dad',
        destinationId: 'da-nang',
        country: 'Vietnam',
        city: 'Da Nang',
        arrivalDate: '2027-02-10',
        departureDate: '2027-03-10',
        visaStatus: 'application_in_progress',
        transportBooked: false,
        notes: '',
        checklist: [],
      },
    ],
    expenses: [],
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  };
}

test('addDaysToIsoDate handles month and leap-year boundaries in UTC', () => {
  assert.equal(addDaysToIsoDate('2027-01-31', 1), '2027-02-01');
  assert.equal(addDaysToIsoDate('2028-02-28', 1), '2028-02-29');
  assert.equal(addDaysToIsoDate('2027-03-01', -1), '2027-02-28');
});

test('sanitizeExternalCalendarUrl only permits https URLs', () => {
  assert.equal(
    sanitizeExternalCalendarUrl('https://www.google.com/calendar/event?eid=abc'),
    'https://www.google.com/calendar/event?eid=abc'
  );
  assert.equal(sanitizeExternalCalendarUrl('http://calendar.google.com/event'), null);
  assert.equal(sanitizeExternalCalendarUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeExternalCalendarUrl('data:text/html,<h1>x</h1>'), null);
  assert.equal(sanitizeExternalCalendarUrl(''), null);
});

test('listCalendarEvents sends Bearer token, filters cancelled events, and sanitizes htmlLink', async () => {
  let seenUrl = '';
  let seenAuth = '';

  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    seenUrl = String(input);
    const headers = init?.headers as Record<string, string>;
    seenAuth = headers?.Authorization || '';
    return new Response(
      JSON.stringify({
        items: [
          {
            id: 'ev-1',
            summary: 'Team Standup',
            status: 'confirmed',
            htmlLink: 'https://calendar.google.com/event?eid=1',
            start: { dateTime: '2027-01-12T09:00:00Z' },
            end: { dateTime: '2027-01-12T09:30:00Z' },
          },
          {
            id: 'ev-unsafe',
            summary: 'Unsafe Link Event',
            status: 'confirmed',
            htmlLink: 'javascript:alert(1)',
            start: { date: '2027-01-13' },
            end: { date: '2027-01-14' },
          },
          {
            id: 'ev-cancelled',
            summary: 'Cancelled Event',
            status: 'cancelled',
            start: { date: '2027-01-14' },
            end: { date: '2027-01-15' },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  const events = await listCalendarEvents(
    'test-token-123',
    '2027-01-01T00:00:00Z',
    '2027-01-31T23:59:59Z',
    { fetchImpl: mockFetch }
  );

  assert.equal(seenAuth, 'Bearer test-token-123');
  assert.ok(seenUrl.includes('singleEvents=true'));
  assert.ok(seenUrl.includes('orderBy=startTime'));
  assert.equal(events.length, 2);
  assert.equal(events[0].htmlLink, 'https://calendar.google.com/event?eid=1');
  assert.equal(events[1].htmlLink, undefined);
});

test('listCalendarEvents throws GoogleCalendarUnauthorizedError on 401', async () => {
  const mockFetch = (async () => new Response('Unauthorized', { status: 401 })) as typeof fetch;

  await assert.rejects(
    () =>
      listCalendarEvents('expired-token', '2027-01-01T00:00:00Z', '2027-01-31T23:59:59Z', {
        fetchImpl: mockFetch,
      }),
    GoogleCalendarUnauthorizedError
  );
});

test('createCalendarEvent formats all-day exclusive end.date (+1 day) and extendedProperties', async () => {
  let capturedBody: Record<string, unknown> = {};

  const mockFetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    capturedBody = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
    return new Response(
      JSON.stringify({
        id: 'created-1',
        summary: capturedBody.summary,
        start: capturedBody.start,
        end: capturedBody.end,
        extendedProperties: capturedBody.extendedProperties,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  const created = await createCalendarEvent(
    'valid-token',
    {
      summary: 'Chiang Mai Stay',
      allDay: true,
      startDate: '2027-01-10',
      endDate: '2027-02-09',
      location: 'Chiang Mai, Thailand',
      nomadTripId: 'trip-se-asia',
      nomadStayId: 'stay-cnx',
    },
    { fetchImpl: mockFetch }
  );

  assert.equal(created.id, 'created-1');
  assert.deepEqual(capturedBody.start, { date: '2027-01-10' });
  assert.deepEqual(capturedBody.end, { date: '2027-02-10' });
  assert.deepEqual(capturedBody.extendedProperties, {
    private: { nomadTripId: 'trip-se-asia', nomadStayId: 'stay-cnx' },
  });
});

test('createCalendarEvent formats timed events and handles 401', async () => {
  let capturedBody: Record<string, unknown> = {};

  const mockFetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    capturedBody = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
    return new Response(
      JSON.stringify({
        id: 'timed-1',
        summary: capturedBody.summary,
        start: capturedBody.start,
        end: capturedBody.end,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  await createCalendarEvent(
    'valid-token',
    {
      summary: 'Remote Work Block',
      allDay: false,
      startDate: '2027-01-12',
      endDate: '2027-01-12',
      startTime: '09:00',
      endTime: '17:30',
      timeZone: 'Europe/London',
    },
    { fetchImpl: mockFetch }
  );

  assert.deepEqual(capturedBody.start, {
    dateTime: '2027-01-12T09:00:00',
    timeZone: 'Europe/London',
  });
  assert.deepEqual(capturedBody.end, {
    dateTime: '2027-01-12T17:30:00',
    timeZone: 'Europe/London',
  });

  const unauthFetch = (async () => new Response('', { status: 401 })) as typeof fetch;
  await assert.rejects(
    () =>
      createCalendarEvent(
        'expired-token',
        {
          summary: 'Remote Work Block',
          allDay: false,
          startDate: '2027-01-12',
          endDate: '2027-01-12',
        },
        { fetchImpl: unauthFetch }
      ),
    GoogleCalendarUnauthorizedError
  );
});

test('deleteCalendarEvent sends DELETE with encoded event ID and handles 401', async () => {
  let capturedUrl = '';
  let capturedMethod = '';

  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = String(input);
    capturedMethod = init?.method || '';
    return new Response(null, { status: 204 });
  }) as typeof fetch;

  await deleteCalendarEvent('valid-token', 'evt/with space', { fetchImpl: mockFetch });
  assert.equal(capturedMethod, 'DELETE');
  assert.ok(capturedUrl.endsWith('/evt%2Fwith%20space'));

  const unauthFetch = (async () => new Response('', { status: 401 })) as typeof fetch;
  await assert.rejects(
    () => deleteCalendarEvent('expired-token', 'evt-1', { fetchImpl: unauthFetch }),
    GoogleCalendarUnauthorizedError
  );
});

test('buildTripStayCalendarInputs prevents duplicates via extendedProperties and description tags', () => {
  const trip = makeMockTrip();
  const existingEvents: GoogleCalendarEvent[] = [
    {
      id: 'g-1',
      summary: 'Chiang Mai, Thailand',
      start: { date: '2027-01-10' },
      end: { date: '2027-02-10' },
      extendedProperties: { private: { nomadTripId: 'trip-se-asia', nomadStayId: 'stay-cnx' } },
    },
    {
      id: 'g-2',
      summary: 'Da Nang (fallback tag)',
      description: 'Synced earlier [nomadTripId:trip-se-asia] [nomadStayId:stay-dad]',
      start: { date: '2027-02-10' },
      end: { date: '2027-03-11' },
    },
  ];

  const allSynced = buildTripStayCalendarInputs(trip, existingEvents);
  assert.equal(allSynced.toCreate.length, 0);
  assert.equal(allSynced.alreadySyncedCount, 2);

  const partial = buildTripStayCalendarInputs(trip, [existingEvents[0]]);
  assert.equal(partial.alreadySyncedCount, 1);
  assert.equal(partial.toCreate.length, 1);
  assert.equal(partial.toCreate[0].nomadStayId, 'stay-dad');
});

test('getGoogleEventDateRange converts exclusive all-day end date to inclusive range', () => {
  const allDayRange = getGoogleEventDateRange({
    id: 'a1',
    summary: 'All day multi',
    start: { date: '2027-01-10' },
    end: { date: '2027-01-13' },
  });
  assert.equal(allDayRange.isAllDay, true);
  assert.equal(allDayRange.startDate, '2027-01-10');
  assert.equal(allDayRange.endDateInclusive, '2027-01-12');

  const timedRange = getGoogleEventDateRange({
    id: 't1',
    summary: 'Deep work',
    start: { dateTime: '2027-01-12T09:00:00+00:00' },
    end: { dateTime: '2027-01-12T17:00:00+00:00' },
  });
  assert.equal(timedRange.isAllDay, false);
  assert.equal(timedRange.startTimeLabel, '09:00–17:00');
});

test('exportCalendarToICS generates valid RFC 5545 output with CRLF, escaping, and deduplication', () => {
  const trip = makeMockTrip();
  const extraGoogleEvents: GoogleCalendarEvent[] = [
    {
      id: 'dup-stay',
      summary: 'Chiang Mai Duplicate',
      start: { date: '2027-01-10' },
      end: { date: '2027-02-10' },
      extendedProperties: { private: { nomadStayId: 'stay-cnx' } },
    },
    {
      id: 'flight-1',
      summary: 'Flight LHR, CNX',
      start: { dateTime: '2027-01-09T20:00:00Z' },
      end: { dateTime: '2027-01-10T10:00:00Z' },
    },
  ];

  const ics = exportCalendarToICS([trip], extraGoogleEvents, new Date('2026-12-24T12:00:00Z'));

  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20270110\r\nDTEND;VALUE=DATE:20270210\r\n'));
  assert.ok(ics.includes('SUMMARY:Chiang Mai\\, Thailand — Southeast Asia Winter\\, 2027'));
  assert.ok(ics.includes('Remote work loop\\; warm weather\\nfast fibre'));
  assert.ok(ics.includes('SUMMARY:Flight LHR\\, CNX'));
  assert.ok(!ics.includes('Chiang Mai Duplicate'), 'Should deduplicate already-exported stay');
});
