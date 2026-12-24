import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar as CalendarIcon,
  CalendarCheck,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  List,
  LogOut,
  MapPin,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { useNomad } from '../../context/NomadContext';
import type { DestinationStay, Trip } from '../../types/nomad';
import {
  clearCalendarAccessToken,
  connectGoogleCalendar,
  formatFirestoreErrorMessage,
  getCalendarAccessToken,
  getCalendarAccountEmail,
  isFirebaseConfigured,
  subscribeCalendarToken,
} from '../../services/firebase';
import {
  clearCachedGoogleCalendarEvents,
  createCalendarEvent,
  deleteCalendarEvent,
  exportCalendarToICS,
  findExistingSyncedEventIds,
  getGoogleEventDateRange,
  GoogleCalendarUnauthorizedError,
  listCalendarEvents,
  loadCachedGoogleCalendarEvents,
  saveCachedGoogleCalendarEvents,
  type GoogleCalendarEvent,
} from '../../services/googleCalendarService';
import { convertWorkingHours } from '../../utils/timezoneEngine';
import { calculateNights } from '../../utils/tripValidator';
import { SemanticLabel } from '../shared/StatusText';
import { GoogleGLogo, PushTripToCalendarModal } from '../modals/PushTripToCalendarModal';

type CalendarDisplayMode = 'month' | 'agenda';

interface TripStayEntry {
  kind: 'trip_stay';
  id: string;
  trip: Trip;
  stay: DestinationStay;
  title: string;
  location: string;
  startDate: string;
  endDate: string;
  localWorkLabel?: string;
}

const WEEKDAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function toIsoDateLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getMondayOfWeek(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const jsDay = copy.getDay(); // 0=Sun..6=Sat
  const diff = jsDay === 0 ? -6 : 1 - jsDay;
  copy.setDate(copy.getDate() + diff);
  return copy;
}

function buildMonthGridDates(year: number, monthIndex: number): Date[] {
  const firstOfMonth = new Date(year, monthIndex, 1);
  const gridStart = getMondayOfWeek(firstOfMonth);
  const days: Date[] = [];
  for (let i = 0; i < 42; i++) {
    days.push(new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i));
  }
  return days;
}

function formatMonthTitle(year: number, monthIndex: number): string {
  return new Date(year, monthIndex, 1).toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
  });
}

function formatReadableDay(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export const CalendarView: React.FC = () => {
  const { state, allDestinations, cloudSync } = useNomad();
  const { trips, preferences } = state;

  const todayIso = useMemo(() => toIsoDateLocal(new Date()), []);

  const [displayMode, setDisplayMode] = useState<CalendarDisplayMode>('month');
  const [cursorYear, setCursorYear] = useState<number>(() => new Date().getFullYear());
  const [cursorMonth, setCursorMonth] = useState<number>(() => new Date().getMonth());
  const [agendaWeekStart, setAgendaWeekStart] = useState<Date>(() => getMondayOfWeek(new Date()));

  // Google Calendar connection & local-only cached events (NEVER stored in Firestore)
  const [accessToken, setAccessToken] = useState<string | null>(() => getCalendarAccessToken());
  const [accountEmail, setAccountEmail] = useState<string | null>(() => getCalendarAccountEmail());
  const [connecting, setConnecting] = useState(false);
  const [tokenExpired, setTokenExpired] = useState(false);

  const initialCache = useMemo(() => loadCachedGoogleCalendarEvents(), []);
  const [googleEvents, setGoogleEvents] = useState<GoogleCalendarEvent[]>(initialCache.events);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(initialCache.cachedAt);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [calendarError, setCalendarError] = useState<string | null>(null);
  const [calendarNotice, setCalendarNotice] = useState<string | null>(null);

  // Interactive modal states
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newAllDay, setNewAllDay] = useState(false);
  const [newStartDate, setNewStartDate] = useState(todayIso);
  const [newEndDate, setNewEndDate] = useState(todayIso);
  const [newStartTime, setNewStartTime] = useState(preferences.workStartTime || '09:00');
  const [newEndTime, setNewEndTime] = useState(preferences.workEndTime || '17:00');
  const [newLocation, setNewLocation] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [creatingEvent, setCreatingEvent] = useState(false);
  const [createFormError, setCreateFormError] = useState<string | null>(null);

  const [selectedTripStay, setSelectedTripStay] = useState<TripStayEntry | null>(null);
  const [selectedGoogleEvent, setSelectedGoogleEvent] = useState<GoogleCalendarEvent | null>(null);
  const [eventToDelete, setEventToDelete] = useState<GoogleCalendarEvent | null>(null);
  const [deletingEvent, setDeletingEvent] = useState(false);
  const [tripToPush, setTripToPush] = useState<Trip | null>(null);

  useEffect(() => {
    return subscribeCalendarToken(({ accessToken: nextToken, email }) => {
      setAccessToken(nextToken);
      setAccountEmail(email);
    });
  }, []);

  // Visible date range for Google Calendar fetch
  const monthGridDates = useMemo(
    () => buildMonthGridDates(cursorYear, cursorMonth),
    [cursorYear, cursorMonth]
  );

  const visibleRange = useMemo(() => {
    if (displayMode === 'month') {
      const startIso = toIsoDateLocal(monthGridDates[0]);
      const endIso = toIsoDateLocal(monthGridDates[monthGridDates.length - 1]);
      return {
        startIso,
        endIso,
        timeMin: `${startIso}T00:00:00Z`,
        timeMax: `${endIso}T23:59:59Z`,
      };
    }
    const startIso = toIsoDateLocal(agendaWeekStart);
    const endDate = new Date(
      agendaWeekStart.getFullYear(),
      agendaWeekStart.getMonth(),
      agendaWeekStart.getDate() + 6
    );
    const endIso = toIsoDateLocal(endDate);
    return {
      startIso,
      endIso,
      timeMin: `${startIso}T00:00:00Z`,
      timeMax: `${endIso}T23:59:59Z`,
    };
  }, [displayMode, monthGridDates, agendaWeekStart]);

  const fetchVisibleGoogleEvents = useCallback(
    async (tokenOverride?: string | null) => {
      const token = tokenOverride ?? accessToken;
      if (!token) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setCalendarError('You are offline. Showing locally cached calendar events and NomadHQ trips.');
        return;
      }

      setLoadingEvents(true);
      setCalendarError(null);
      try {
        const fetched = await listCalendarEvents(token, visibleRange.timeMin, visibleRange.timeMax);
        setGoogleEvents(fetched);
        const nowIso = new Date().toISOString();
        setLastSyncedAt(nowIso);
        saveCachedGoogleCalendarEvents(fetched);
        setTokenExpired(false);
      } catch (err) {
        if (err instanceof GoogleCalendarUnauthorizedError) {
          clearCalendarAccessToken();
          setTokenExpired(true);
          setCalendarError(err.message);
        } else {
          setCalendarError(
            err instanceof Error ? err.message : 'Unable to fetch Google Calendar events.'
          );
        }
      } finally {
        setLoadingEvents(false);
      }
    },
    [accessToken, visibleRange.timeMin, visibleRange.timeMax]
  );

  useEffect(() => {
    if (!accessToken) return;
    void fetchVisibleGoogleEvents(accessToken);
  }, [accessToken, fetchVisibleGoogleEvents]);

  // Flatten local NomadHQ trip stays with local remote-working hours preview
  const tripStayEntries = useMemo<TripStayEntry[]>(() => {
    const list: TripStayEntry[] = [];
    for (const trip of trips) {
      for (const stay of trip.stays) {
        const dest = allDestinations.find((d) => d.id === stay.destinationId);
        let localWorkLabel: string | undefined;
        if (dest) {
          const wh = convertWorkingHours({
            employerTimeZone: preferences.employerTimeZone,
            destinationTimeZone: dest.timeZone,
            workStart: preferences.workStartTime,
            workEnd: preferences.workEndTime,
            dateISO: stay.arrivalDate,
            maxLocalFinishTime: preferences.maxLocalFinishTime,
          });
          localWorkLabel = `${wh.localStart}–${wh.localEnd}`;
        }
        list.push({
          kind: 'trip_stay',
          id: `${trip.id}:${stay.id}`,
          trip,
          stay,
          title: `${stay.city}, ${stay.country}`,
          location: `${stay.city}, ${stay.country}`,
          startDate: stay.arrivalDate,
          endDate: stay.departureDate,
          localWorkLabel,
        });
      }
    }
    return list.sort((a, b) => a.startDate.localeCompare(b.startDate));
  }, [trips, allDestinations, preferences]);

  const syncedIds = useMemo(() => findExistingSyncedEventIds(googleEvents), [googleEvents]);

  // First upcoming NomadHQ trip stay for 1-click "Jump to Trip" navigation
  const nextTripStay = useMemo(() => {
    return tripStayEntries.find((e) => e.endDate >= todayIso) || tripStayEntries[0] || null;
  }, [tripStayEntries, todayIso]);

  const isNextTripVisible = useMemo(() => {
    if (!nextTripStay) return true;
    if (displayMode === 'month') {
      const monthStartIso = toIsoDateLocal(new Date(cursorYear, cursorMonth, 1));
      const monthEndIso = toIsoDateLocal(new Date(cursorYear, cursorMonth + 1, 0));
      return nextTripStay.startDate <= monthEndIso && nextTripStay.endDate >= monthStartIso;
    }
    return (
      nextTripStay.startDate <= visibleRange.endIso && nextTripStay.endDate >= visibleRange.startIso
    );
  }, [nextTripStay, displayMode, cursorYear, cursorMonth, visibleRange]);

  const handleJumpToNextTrip = () => {
    if (!nextTripStay) return;
    const [y, m, d] = nextTripStay.startDate.split('-').map(Number);
    if (!y || !m || !d) return;
    setCursorYear(y);
    setCursorMonth(m - 1);
    setAgendaWeekStart(getMondayOfWeek(new Date(y, m - 1, d)));
  };

  const handleToday = () => {
    const now = new Date();
    setCursorYear(now.getFullYear());
    setCursorMonth(now.getMonth());
    setAgendaWeekStart(getMondayOfWeek(now));
  };

  const handlePrevPeriod = () => {
    if (displayMode === 'month') {
      const prev = new Date(cursorYear, cursorMonth - 1, 1);
      setCursorYear(prev.getFullYear());
      setCursorMonth(prev.getMonth());
    } else {
      setAgendaWeekStart(
        (prev) => new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() - 7)
      );
    }
  };

  const handleNextPeriod = () => {
    if (displayMode === 'month') {
      const next = new Date(cursorYear, cursorMonth + 1, 1);
      setCursorYear(next.getFullYear());
      setCursorMonth(next.getMonth());
    } else {
      setAgendaWeekStart(
        (prev) => new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() + 7)
      );
    }
  };

  const handleConnectGoogleCalendar = async () => {
    setConnecting(true);
    setCalendarError(null);
    setCalendarNotice(null);
    try {
      const result = await connectGoogleCalendar();
      setTokenExpired(false);
      setCalendarNotice(
        result.email
          ? `Connected Google Calendar for ${result.email}.`
          : 'Connected Google Calendar.'
      );
    } catch (err) {
      setCalendarError(formatFirestoreErrorMessage(err));
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnectGoogleCalendar = () => {
    clearCalendarAccessToken();
    clearCachedGoogleCalendarEvents();
    setGoogleEvents([]);
    setLastSyncedAt(null);
    setTokenExpired(false);
    setCalendarError(null);
    setCalendarNotice('Disconnected Google Calendar and cleared local cached events.');
  };

  const handleExportICS = (targetTrips: Trip[] = trips) => {
    const ics = exportCalendarToICS(targetTrips, targetTrips === trips ? googleEvents : []);
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nomadhq-calendar-${todayIso}.ics`;
    a.click();
    URL.revokeObjectURL(url);
    setCalendarNotice('Exported .ics calendar file for offline import.');
  };

  const openCreateModalForDate = (isoDate: string) => {
    setNewTitle('');
    setNewAllDay(false);
    setNewStartDate(isoDate);
    setNewEndDate(isoDate);
    setNewStartTime(preferences.workStartTime || '09:00');
    setNewEndTime(preferences.workEndTime || '17:00');
    setNewLocation('');
    setNewDescription('');
    setCreateFormError(null);
    setCreateModalOpen(true);
  };

  const applyRemoteWorkPreset = () => {
    const activeStay = tripStayEntries.find(
      (s) => newStartDate >= s.startDate && newStartDate <= s.endDate
    );
    setNewAllDay(false);
    setNewTitle(
      activeStay
        ? `Remote Work Block (${activeStay.stay.city})`
        : `Remote Work Block (${preferences.employerTimeZone})`
    );
    setNewStartTime(preferences.workStartTime || '09:00');
    setNewEndTime(preferences.workEndTime || '17:00');
    if (activeStay) {
      setNewLocation(activeStay.location);
      setNewDescription(
        `Employer schedule: ${preferences.workStartTime}–${preferences.workEndTime} (${preferences.employerTimeZone})${
          activeStay.localWorkLabel ? ` · Local shift: ${activeStay.localWorkLabel}` : ''
        }`
      );
    }
  };

  const handleCreateEventSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) {
      setCreateFormError('Please enter an event title.');
      return;
    }
    if (!accessToken) {
      setCreateFormError('Connect Google Calendar first to save new events directly to Google Calendar.');
      return;
    }

    setCreatingEvent(true);
    setCreateFormError(null);
    try {
      const created = await createCalendarEvent(accessToken, {
        summary: newTitle.trim(),
        allDay: newAllDay,
        startDate: newStartDate,
        endDate: newEndDate >= newStartDate ? newEndDate : newStartDate,
        startTime: newAllDay ? undefined : newStartTime,
        endTime: newAllDay ? undefined : newEndTime,
        location: newLocation.trim() || undefined,
        description: newDescription.trim() || undefined,
      });

      setGoogleEvents((prev) => {
        const next = [...prev, created];
        saveCachedGoogleCalendarEvents(next);
        return next;
      });
      setLastSyncedAt(new Date().toISOString());
      setCreateModalOpen(false);
      setCalendarNotice(`Added "${created.summary}" to your primary Google Calendar.`);
    } catch (err) {
      if (err instanceof GoogleCalendarUnauthorizedError) {
        clearCalendarAccessToken();
        setTokenExpired(true);
        setCreateFormError(err.message);
      } else {
        setCreateFormError(
          err instanceof Error ? err.message : 'Unable to create Google Calendar event.'
        );
      }
    } finally {
      setCreatingEvent(false);
    }
  };

  const handleConfirmDeleteEvent = async () => {
    if (!eventToDelete || !accessToken) return;
    setDeletingEvent(true);
    setCalendarError(null);
    try {
      await deleteCalendarEvent(accessToken, eventToDelete.id);
      setGoogleEvents((prev) => {
        const next = prev.filter((ev) => ev.id !== eventToDelete.id);
        saveCachedGoogleCalendarEvents(next);
        return next;
      });
      setCalendarNotice(`Removed "${eventToDelete.summary}" from Google Calendar.`);
      setEventToDelete(null);
      setSelectedGoogleEvent(null);
    } catch (err) {
      if (err instanceof GoogleCalendarUnauthorizedError) {
        clearCalendarAccessToken();
        setTokenExpired(true);
        setCalendarError(err.message);
        setEventToDelete(null);
      } else {
        setCalendarError(
          err instanceof Error ? err.message : 'Unable to delete Google Calendar event.'
        );
      }
    } finally {
      setDeletingEvent(false);
    }
  };

  // Pre-compute items per day for the visible grid/week
  const getItemsForDay = useCallback(
    (isoDate: string) => {
      const matchingStays = tripStayEntries.filter(
        (entry) => entry.startDate <= isoDate && entry.endDate >= isoDate
      );
      const matchingGoogle = googleEvents.filter((ev) => {
        const range = getGoogleEventDateRange(ev);
        return range.startDate <= isoDate && range.endDateInclusive >= isoDate;
      });
      return { matchingStays, matchingGoogle };
    },
    [tripStayEntries, googleEvents]
  );

  const agendaDays = useMemo(() => {
    const list: string[] = [];
    for (let i = 0; i < 7; i++) {
      list.push(
        toIsoDateLocal(
          new Date(
            agendaWeekStart.getFullYear(),
            agendaWeekStart.getMonth(),
            agendaWeekStart.getDate() + i
          )
        )
      );
    }
    return list;
  }, [agendaWeekStart]);

  const periodHeading =
    displayMode === 'month'
      ? formatMonthTitle(cursorYear, cursorMonth)
      : `${formatReadableDay(agendaDays[0])} – ${formatReadableDay(agendaDays[6])}`;

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-[#1C1917] dark:text-[#F5F2EB]">
            Calendar
          </h1>
          <p className="mt-1 text-sm text-[#57534E] dark:text-[#A8A29E]">
            Unified schedule of your NomadHQ trips, remote-work blocks, and Google Calendar events.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleExportICS(trips)}
            className="we-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold"
          >
            <Download className="h-3.5 w-3.5 text-[#2F5D50] dark:text-[#52947E]" strokeWidth={1.5} />
            Export .ics
          </button>
          <button
            type="button"
            onClick={() => openCreateModalForDate(todayIso)}
            className="we-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
            New Event
          </button>
        </div>
      </div>

      {/* Google Calendar Connection & Sync Bar */}
      <div className="we-card p-4 sm:p-5 space-y-3">
        {accessToken ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 min-w-0">
              <SemanticLabel tone="teal">Google Calendar Connected</SemanticLabel>
              {accountEmail && (
                <span className="text-xs font-medium text-[#1C1917] dark:text-[#F5F2EB] truncate">
                  {accountEmail}
                </span>
              )}
              {lastSyncedAt && (
                <span className="font-mono text-[11px] tabular-nums text-[#57534E] dark:text-[#A8A29E]">
                  Synced{' '}
                  {new Date(lastSyncedAt).toLocaleTimeString('en-GB', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void fetchVisibleGoogleEvents()}
                disabled={loadingEvents}
                className="we-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 text-[#2F5D50] dark:text-[#52947E] ${
                    loadingEvents ? 'animate-spin' : ''
                  }`}
                  strokeWidth={1.5}
                />
                {loadingEvents ? 'Syncing…' : 'Refresh'}
              </button>
              <button
                type="button"
                onClick={handleDisconnectGoogleCalendar}
                className="we-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#57534E] dark:text-[#A8A29E]"
              >
                <LogOut className="h-3.5 w-3.5" strokeWidth={1.5} />
                Disconnect
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-sm font-bold text-[#1C1917] dark:text-[#F5F2EB]">
                  {tokenExpired ? 'Google Calendar Session Expired' : 'Google Calendar Two-Way Sync'}
                </h2>
                <SemanticLabel tone={tokenExpired ? 'amber' : 'grey'}>
                  {tokenExpired ? 'Reconnect required' : 'Local-only mode'}
                </SemanticLabel>
              </div>
              <p className="text-xs leading-relaxed text-[#57534E] dark:text-[#A8A29E]">
                {tokenExpired
                  ? 'Your temporary 1-hour Google Calendar session expired. Reconnect below to continue viewing and syncing live events without losing your local view.'
                  : 'View upcoming Google Calendar events alongside your NomadHQ trips, create events, and push trips two-way with your permission. All local NomadHQ trips and .ics export remain available offline.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isFirebaseConfigured ? (
                <button
                  type="button"
                  onClick={() => void handleConnectGoogleCalendar()}
                  disabled={connecting}
                  className="we-btn-secondary inline-flex items-center gap-2.5 px-4 py-2 text-xs font-semibold shadow-xs"
                >
                  <GoogleGLogo className="h-4 w-4" />
                  {connecting
                    ? 'Connecting…'
                    : tokenExpired
                      ? 'Reconnect Google Calendar'
                      : 'Sign in with Google'}
                </button>
              ) : (
                <SemanticLabel tone="amber">Google Sign-In unavailable</SemanticLabel>
              )}
            </div>
          </div>
        )}

        {calendarError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#B45309]/25 bg-[#B45309]/10 px-3 py-2 text-xs text-[#B45309] dark:border-[#F59E0B]/30 dark:bg-[#F59E0B]/15 dark:text-[#F59E0B]"
          >
            <span className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.5} />
              {calendarError}
            </span>
            {tokenExpired && (
              <button
                type="button"
                onClick={() => void handleConnectGoogleCalendar()}
                disabled={connecting}
                className="we-btn-secondary inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold"
              >
                <GoogleGLogo className="h-3.5 w-3.5" />
                Reconnect Google Calendar
              </button>
            )}
          </div>
        )}

        {calendarNotice && (
          <div className="flex items-center justify-between gap-2 rounded-[10px] border border-[#2F5D50]/25 bg-[#2F5D50]/10 px-3 py-2 text-xs font-medium text-[#2F5D50] dark:border-[#52947E]/30 dark:bg-[#52947E]/15 dark:text-[#52947E]">
            <span className="flex items-center gap-2">
              <CalendarCheck className="h-4 w-4 shrink-0" strokeWidth={1.5} />
              {calendarNotice}
            </span>
            <button
              type="button"
              onClick={() => setCalendarNotice(null)}
              aria-label="Dismiss notice"
              className="rounded p-0.5 hover:bg-[#2F5D50]/15"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>
          </div>
        )}
      </div>

      {/* Controls Bar: Navigation + View Toggle + Colour Legend */}
      <div className="we-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-[10px] border border-[#E2DDD5] bg-[#FFFFFF] dark:border-[#332F2A] dark:bg-[#201E1B]">
            <button
              type="button"
              onClick={handlePrevPeriod}
              aria-label={displayMode === 'month' ? 'Previous month' : 'Previous week'}
              className="p-2 text-[#57534E] hover:bg-[#EFECE6] hover:text-[#1C1917] rounded-l-[10px] dark:text-[#A8A29E] dark:hover:bg-[#2A2723] dark:hover:text-[#F5F2EB] transition-colors duration-150"
            >
              <ChevronLeft className="h-4 w-4" strokeWidth={1.5} />
            </button>
            <button
              type="button"
              onClick={handleToday}
              className="border-x border-[#E2DDD5] px-3 py-1.5 text-xs font-semibold text-[#1C1917] hover:bg-[#EFECE6] dark:border-[#332F2A] dark:text-[#F5F2EB] dark:hover:bg-[#2A2723] transition-colors duration-150"
            >
              Today
            </button>
            <button
              type="button"
              onClick={handleNextPeriod}
              aria-label={displayMode === 'month' ? 'Next month' : 'Next week'}
              className="p-2 text-[#57534E] hover:bg-[#EFECE6] hover:text-[#1C1917] rounded-r-[10px] dark:text-[#A8A29E] dark:hover:bg-[#2A2723] dark:hover:text-[#F5F2EB] transition-colors duration-150"
            >
              <ChevronRight className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </div>

          <h2 className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F2EB] ml-1">
            {periodHeading}
          </h2>

          {nextTripStay && !isNextTripVisible && (
            <button
              type="button"
              onClick={handleJumpToNextTrip}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#C2410C]/25 bg-[#C2410C]/10 px-3 py-1 text-[11px] font-semibold text-[#C2410C] hover:bg-[#C2410C]/15 dark:border-[#EA580C]/35 dark:bg-[#EA580C]/15 dark:text-[#EA580C] transition-colors duration-150"
            >
              Jump to {nextTripStay.stay.city} ({nextTripStay.startDate.slice(0, 7)})
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Colour Legend */}
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C2410C]/25 bg-[#C2410C]/10 px-2.5 py-0.5 font-medium text-[#C2410C] dark:border-[#EA580C]/35 dark:bg-[#EA580C]/15 dark:text-[#EA580C]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#C2410C] dark:bg-[#EA580C]" />
              NomadHQ Trips
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2F5D50]/25 bg-[#2F5D50]/12 px-2.5 py-0.5 font-medium text-[#2F5D50] dark:border-[#52947E]/35 dark:bg-[#52947E]/15 dark:text-[#52947E]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#2F5D50] dark:bg-[#52947E]" />
              Google Calendar
            </span>
          </div>

          {/* Month / Agenda Toggle */}
          <div
            role="tablist"
            aria-label="Calendar view mode"
            className="inline-flex items-center gap-1 rounded-full bg-[#EFECE6] p-1 dark:bg-[#2A2723]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={displayMode === 'month'}
              onClick={() => setDisplayMode('month')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs ${
                displayMode === 'month'
                  ? 'we-chip-sage font-semibold'
                  : 'rounded-full font-medium text-[#57534E] hover:text-[#1C1917] dark:text-[#A8A29E] dark:hover:text-[#F5F2EB]'
              }`}
            >
              <CalendarIcon className="h-3.5 w-3.5" strokeWidth={1.5} />
              Month
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={displayMode === 'agenda'}
              onClick={() => setDisplayMode('agenda')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs ${
                displayMode === 'agenda'
                  ? 'we-chip-sage font-semibold'
                  : 'rounded-full font-medium text-[#57534E] hover:text-[#1C1917] dark:text-[#A8A29E] dark:hover:text-[#F5F2EB]'
              }`}
            >
              <List className="h-3.5 w-3.5" strokeWidth={1.5} />
              Agenda
            </button>
          </div>
        </div>
      </div>

      {/* Main Calendar Canvas */}
      {displayMode === 'month' ? (
        <div className="we-card overflow-hidden">
          {/* Weekday Headers */}
          <div className="grid grid-cols-7 border-b border-[#E2DDD5] bg-[#EFECE6]/60 dark:border-[#332F2A] dark:bg-[#2A2723]/60">
            {WEEKDAY_HEADERS.map((day) => (
              <div
                key={day}
                className="px-2 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wider text-[#57534E] dark:text-[#A8A29E]"
              >
                {day}
              </div>
            ))}
          </div>

          {/* 6x7 Day Cells */}
          <div className="grid grid-cols-7 divide-x divide-y divide-[#E2DDD5] dark:divide-[#332F2A]">
            {monthGridDates.map((dateObj) => {
              const iso = toIsoDateLocal(dateObj);
              const inCurrentMonth = dateObj.getMonth() === cursorMonth;
              const isToday = iso === todayIso;
              const { matchingStays, matchingGoogle } = getItemsForDay(iso);

              const visibleStays = matchingStays.slice(0, 2);
              const visibleGoogle = matchingGoogle.slice(0, Math.max(1, 3 - visibleStays.length));
              const totalCount = matchingStays.length + matchingGoogle.length;
              const shownCount = visibleStays.length + visibleGoogle.length;
              const overflowCount = Math.max(0, totalCount - shownCount);

              return (
                <div
                  key={iso}
                  className={`min-h-[92px] sm:min-h-[112px] p-1.5 sm:p-2 transition-colors duration-150 ${
                    inCurrentMonth
                      ? 'bg-[#FFFFFF] dark:bg-[#201E1B]'
                      : 'bg-[#F7F5F0]/70 dark:bg-[#161513]/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <button
                      type="button"
                      onClick={() => openCreateModalForDate(iso)}
                      aria-label={`Add event on ${iso}`}
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-full font-mono text-xs tabular-nums transition-colors duration-150 ${
                        isToday
                          ? 'bg-[#2F5D50] font-semibold text-white dark:bg-[#52947E] dark:text-[#161513]'
                          : inCurrentMonth
                            ? 'text-[#1C1917] hover:bg-[#EFECE6] dark:text-[#F5F2EB] dark:hover:bg-[#2A2723]'
                            : 'text-[#57534E]/55 hover:bg-[#EFECE6] dark:text-[#A8A29E]/50 dark:hover:bg-[#2A2723]'
                      }`}
                    >
                      {dateObj.getDate()}
                    </button>
                    {loadingEvents && isToday && (
                      <span className="h-1.5 w-1.5 rounded-full bg-[#2F5D50] animate-pulse dark:bg-[#52947E]" />
                    )}
                  </div>

                  <div className="space-y-1">
                    {visibleStays.map((entry) => (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => setSelectedTripStay(entry)}
                        title={`${entry.title} (${entry.trip.name})`}
                        className="block w-full truncate rounded-full border border-[#C2410C]/25 bg-[#C2410C]/12 px-2 py-0.5 text-left text-[10px] sm:text-[11px] font-medium text-[#C2410C] hover:bg-[#C2410C]/20 dark:border-[#EA580C]/35 dark:bg-[#EA580C]/15 dark:text-[#EA580C] dark:hover:bg-[#EA580C]/25 transition-colors duration-150"
                      >
                        {entry.stay.city}
                      </button>
                    ))}

                    {visibleGoogle.map((ev) => {
                      const range = getGoogleEventDateRange(ev);
                      return (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() => setSelectedGoogleEvent(ev)}
                          title={ev.summary}
                          className="block w-full truncate rounded-full border border-[#2F5D50]/25 bg-[#2F5D50]/12 px-2 py-0.5 text-left text-[10px] sm:text-[11px] font-medium text-[#2F5D50] hover:bg-[#2F5D50]/20 dark:border-[#52947E]/35 dark:bg-[#52947E]/15 dark:text-[#52947E] dark:hover:bg-[#52947E]/25 transition-colors duration-150"
                        >
                          {!range.isAllDay && (
                            <span className="font-mono text-[9px] tabular-nums mr-1 opacity-80">
                              {range.startTimeLabel.slice(0, 5)}
                            </span>
                          )}
                          {ev.summary}
                        </button>
                      );
                    })}

                    {overflowCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setAgendaWeekStart(getMondayOfWeek(dateObj));
                          setDisplayMode('agenda');
                        }}
                        className="block w-full px-1.5 text-left font-mono text-[10px] font-medium text-[#57534E] hover:text-[#1C1917] dark:text-[#A8A29E] dark:hover:text-[#F5F2EB]"
                      >
                        +{overflowCount} more
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* Agenda / Week View */
        <div className="space-y-3">
          {loadingEvents && (
            <div className="we-card p-5 space-y-3">
              <div className="h-4 w-40 rounded bg-[#EFECE6] animate-pulse dark:bg-[#2A2723]" />
              <div className="h-12 w-full rounded-xl bg-[#EFECE6]/70 animate-pulse dark:bg-[#2A2723]/70" />
            </div>
          )}

          {agendaDays.map((iso) => {
            const { matchingStays, matchingGoogle } = getItemsForDay(iso);
            const isToday = iso === todayIso;
            const hasItems = matchingStays.length > 0 || matchingGoogle.length > 0;

            return (
              <div key={iso} className="we-card p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h3 className="font-display text-sm font-bold text-[#1C1917] dark:text-[#F5F2EB]">
                      {formatReadableDay(iso)}
                    </h3>
                    {isToday && <SemanticLabel tone="teal">Today</SemanticLabel>}
                  </div>
                  <button
                    type="button"
                    onClick={() => openCreateModalForDate(iso)}
                    className="inline-flex items-center gap-1 rounded-[10px] px-2.5 py-1 text-xs font-medium text-[#57534E] hover:bg-[#EFECE6] hover:text-[#1C1917] dark:text-[#A8A29E] dark:hover:bg-[#2A2723] dark:hover:text-[#F5F2EB] transition-colors duration-150"
                  >
                    <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                    Add event
                  </button>
                </div>

                {!hasItems ? (
                  <p className="text-xs text-[#57534E]/80 dark:text-[#A8A29E]/80">
                    No trips or calendar events scheduled.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {matchingStays.map((entry) => {
                      const alreadySynced = syncedIds.stayIds.has(entry.stay.id);
                      return (
                        <button
                          key={entry.id}
                          type="button"
                          onClick={() => setSelectedTripStay(entry)}
                          className="w-full text-left rounded-xl border border-[#C2410C]/25 bg-[#C2410C]/8 p-3 hover:bg-[#C2410C]/14 dark:border-[#EA580C]/30 dark:bg-[#EA580C]/12 dark:hover:bg-[#EA580C]/18 transition-colors duration-150"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-full bg-[#C2410C]/15 px-2 py-0.5 text-[10px] font-semibold text-[#C2410C] dark:bg-[#EA580C]/20 dark:text-[#EA580C]">
                                NomadHQ Stay
                              </span>
                              <span className="text-xs font-bold text-[#1C1917] dark:text-[#F5F2EB]">
                                {entry.title} — {entry.trip.name}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              {alreadySynced && <SemanticLabel tone="teal">Synced</SemanticLabel>}
                              <span className="font-mono text-[11px] tabular-nums text-[#57534E] dark:text-[#A8A29E]">
                                {entry.startDate} → {entry.endDate}
                              </span>
                            </div>
                          </div>
                          {entry.localWorkLabel && (
                            <p className="mt-1.5 flex items-center gap-1.5 font-mono text-[11px] tabular-nums text-[#57534E] dark:text-[#A8A29E]">
                              <Clock className="h-3 w-3 text-[#C2410C] dark:text-[#EA580C]" strokeWidth={1.5} />
                              Local remote work shift: {entry.localWorkLabel}
                            </p>
                          )}
                        </button>
                      );
                    })}

                    {matchingGoogle.map((ev) => {
                      const range = getGoogleEventDateRange(ev);
                      return (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() => setSelectedGoogleEvent(ev)}
                          className="w-full text-left rounded-xl border border-[#2F5D50]/25 bg-[#2F5D50]/8 p-3 hover:bg-[#2F5D50]/14 dark:border-[#52947E]/30 dark:bg-[#52947E]/12 dark:hover:bg-[#52947E]/18 transition-colors duration-150"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-full bg-[#2F5D50]/15 px-2 py-0.5 text-[10px] font-semibold text-[#2F5D50] dark:bg-[#52947E]/20 dark:text-[#52947E]">
                                Google Calendar
                              </span>
                              <span className="text-xs font-bold text-[#1C1917] dark:text-[#F5F2EB]">
                                {ev.summary}
                              </span>
                            </div>
                            <span className="font-mono text-[11px] tabular-nums text-[#2F5D50] dark:text-[#52947E]">
                              {range.startTimeLabel}
                            </span>
                          </div>
                          {ev.location && (
                            <p className="mt-1 flex items-center gap-1 text-[11px] text-[#57534E] dark:text-[#A8A29E]">
                              <MapPin className="h-3 w-3 shrink-0" strokeWidth={1.5} />
                              {ev.location}
                            </p>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* NomadHQ Trips Two-Way Push & Offline Export Strip */}
      <div className="we-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F2EB]">
              NomadHQ Trips Ready to Sync
            </h2>
            <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
              Push trip stays directly to your primary Google Calendar with automatic duplicate prevention, or export as an offline .ics file.
            </p>
          </div>
          {!cloudSync.isOnline && <SemanticLabel tone="amber">Offline · .ics export ready</SemanticLabel>}
        </div>

        {trips.length === 0 ? (
          <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
            No trips planned yet. Create a trip in the Trips tab to see it here.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {trips.map((trip) => {
              const syncedCount = trip.stays.filter((s) => syncedIds.stayIds.has(s.id)).length;
              const firstArrival = trip.stays[0]?.arrivalDate;
              const lastDeparture = trip.stays[trip.stays.length - 1]?.departureDate;
              return (
                <div
                  key={trip.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-[#E2DDD5] bg-[#F7F5F0]/80 p-4 dark:border-[#332F2A] dark:bg-[#161513]/80"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-display text-sm font-bold text-[#1C1917] dark:text-[#F5F2EB]">
                        {trip.name}
                      </p>
                      {trip.isDemonstration && <SemanticLabel tone="amber">Demonstration</SemanticLabel>}
                      {syncedCount > 0 && (
                        <SemanticLabel tone="teal">
                          {syncedCount}/{trip.stays.length} synced
                        </SemanticLabel>
                      )}
                    </div>
                    <p className="font-mono text-[11px] tabular-nums text-[#57534E] dark:text-[#A8A29E]">
                      {trip.stays.length} {trip.stays.length === 1 ? 'stay' : 'stays'}
                      {firstArrival && lastDeparture ? ` · ${firstArrival} → ${lastDeparture}` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setTripToPush(trip)}
                      className="we-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold"
                    >
                      <CalendarPlus
                        className="h-3.5 w-3.5 text-[#C2410C] dark:text-[#EA580C]"
                        strokeWidth={1.5}
                      />
                      Push to Google Calendar
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportICS([trip])}
                      className="we-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
                    >
                      <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                      .ics
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Create Event Modal */}
      {createModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-gcal-event-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#161513]/60 p-4 backdrop-blur-xs"
        >
          <form onSubmit={handleCreateEventSubmit} className="we-card w-full max-w-lg overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-[#E2DDD5] px-5 py-4 dark:border-[#332F2A]">
              <h2
                id="create-gcal-event-title"
                className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F2EB]"
              >
                New Google Calendar Event
              </h2>
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                aria-label="Close new event modal"
                className="rounded-[10px] p-1.5 text-[#57534E] hover:bg-[#EFECE6] dark:text-[#A8A29E] dark:hover:bg-[#2A2723]"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </div>

            <div className="space-y-4 p-5">
              {!accessToken && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#B45309]/25 bg-[#B45309]/10 p-3 text-xs text-[#B45309] dark:border-[#F59E0B]/30 dark:bg-[#F59E0B]/15 dark:text-[#F59E0B]">
                  <span>Connect Google Calendar to save this event directly to your calendar.</span>
                  <button
                    type="button"
                    onClick={() => void handleConnectGoogleCalendar()}
                    disabled={connecting}
                    className="we-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold"
                  >
                    <GoogleGLogo className="h-3.5 w-3.5" />
                    {connecting ? 'Connecting…' : 'Sign in with Google'}
                  </button>
                </div>
              )}

              {createFormError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-[10px] border border-[#B91C1C]/25 bg-[#B91C1C]/10 px-3 py-2 text-xs text-[#B91C1C] dark:border-[#EF4444]/30 dark:bg-[#EF4444]/15 dark:text-[#EF4444]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
                  <span>{createFormError}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
                  Quick template
                </span>
                <button
                  type="button"
                  onClick={applyRemoteWorkPreset}
                  className="rounded-full border border-[#C2410C]/25 bg-[#C2410C]/10 px-3 py-1 text-[11px] font-semibold text-[#C2410C] hover:bg-[#C2410C]/15 dark:border-[#EA580C]/35 dark:bg-[#EA580C]/15 dark:text-[#EA580C]"
                >
                  Prefill Remote Work Block ({preferences.workStartTime}–{preferences.workEndTime})
                </button>
              </div>

              <div>
                <label
                  htmlFor="new-cal-title"
                  className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]"
                >
                  Event title
                </label>
                <input
                  id="new-cal-title"
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Flight to Da Nang or Remote Work Block"
                  className="we-input mt-1 w-full px-3 py-2 text-sm"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#1C1917] dark:text-[#F5F2EB] cursor-pointer">
                <input
                  type="checkbox"
                  checked={newAllDay}
                  onChange={(e) => setNewAllDay(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#2F5D50] dark:accent-[#52947E]"
                />
                All-day event
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="new-cal-start-date"
                    className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]"
                  >
                    Start date
                  </label>
                  <input
                    id="new-cal-start-date"
                    type="date"
                    required
                    value={newStartDate}
                    onChange={(e) => {
                      setNewStartDate(e.target.value);
                      if (e.target.value > newEndDate) setNewEndDate(e.target.value);
                    }}
                    className="we-input mt-1 w-full px-3 py-2 text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label
                    htmlFor="new-cal-end-date"
                    className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]"
                  >
                    End date
                  </label>
                  <input
                    id="new-cal-end-date"
                    type="date"
                    required
                    min={newStartDate}
                    value={newEndDate}
                    onChange={(e) => setNewEndDate(e.target.value)}
                    className="we-input mt-1 w-full px-3 py-2 text-xs font-mono tabular-nums"
                  />
                </div>

                {!newAllDay && (
                  <>
                    <div>
                      <label
                        htmlFor="new-cal-start-time"
                        className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]"
                      >
                        Start time
                      </label>
                      <input
                        id="new-cal-start-time"
                        type="time"
                        value={newStartTime}
                        onChange={(e) => setNewStartTime(e.target.value)}
                        className="we-input mt-1 w-full px-3 py-2 text-xs font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="new-cal-end-time"
                        className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]"
                      >
                        End time
                      </label>
                      <input
                        id="new-cal-end-time"
                        type="time"
                        value={newEndTime}
                        onChange={(e) => setNewEndTime(e.target.value)}
                        className="we-input mt-1 w-full px-3 py-2 text-xs font-mono tabular-nums"
                      />
                    </div>
                  </>
                )}
              </div>

              <div>
                <label
                  htmlFor="new-cal-location"
                  className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]"
                >
                  Location (optional)
                </label>
                <input
                  id="new-cal-location"
                  type="text"
                  value={newLocation}
                  onChange={(e) => setNewLocation(e.target.value)}
                  placeholder="e.g. Chiang Mai, Thailand"
                  className="we-input mt-1 w-full px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="new-cal-desc"
                  className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]"
                >
                  Description (optional)
                </label>
                <textarea
                  id="new-cal-desc"
                  rows={2}
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Notes, booking reference, or working-hours reminder"
                  className="we-input mt-1 w-full px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[#E2DDD5] px-5 py-3.5 dark:border-[#332F2A]">
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="we-btn-secondary px-4 py-2 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creatingEvent || !accessToken}
                className="we-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                {creatingEvent ? 'Adding…' : 'Add to Google Calendar'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Selected NomadHQ Trip Stay Detail Modal */}
      {selectedTripStay && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="trip-stay-detail-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#161513]/60 p-4 backdrop-blur-xs"
        >
          <div className="we-card w-full max-w-md overflow-hidden">
            <div className="flex items-start justify-between gap-2 border-b border-[#E2DDD5] px-5 py-4 dark:border-[#332F2A]">
              <div>
                <span className="inline-flex items-center rounded-full border border-[#C2410C]/25 bg-[#C2410C]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#C2410C] dark:border-[#EA580C]/35 dark:bg-[#EA580C]/15 dark:text-[#EA580C]">
                  NomadHQ Trip Stay
                </span>
                <h2
                  id="trip-stay-detail-title"
                  className="mt-2 font-display text-base font-bold text-[#1C1917] dark:text-[#F5F2EB]"
                >
                  {selectedTripStay.title}
                </h2>
                <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
                  {selectedTripStay.trip.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTripStay(null)}
                aria-label="Close stay details"
                className="rounded-[10px] p-1.5 text-[#57534E] hover:bg-[#EFECE6] dark:text-[#A8A29E] dark:hover:bg-[#2A2723]"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </div>

            <div className="space-y-3 p-5 text-xs">
              <div className="flex items-center justify-between rounded-xl bg-[#EFECE6]/70 px-3.5 py-2.5 dark:bg-[#2A2723]/70">
                <span className="text-[#57534E] dark:text-[#A8A29E]">Dates</span>
                <span className="font-mono font-semibold tabular-nums text-[#1C1917] dark:text-[#F5F2EB]">
                  {selectedTripStay.startDate} → {selectedTripStay.endDate} (
                  {calculateNights(selectedTripStay.startDate, selectedTripStay.endDate)} nights)
                </span>
              </div>

              {selectedTripStay.localWorkLabel && (
                <div className="flex items-center justify-between rounded-xl bg-[#EFECE6]/70 px-3.5 py-2.5 dark:bg-[#2A2723]/70">
                  <span className="text-[#57534E] dark:text-[#A8A29E]">Local work hours</span>
                  <span className="font-mono font-semibold tabular-nums text-[#1C1917] dark:text-[#F5F2EB]">
                    {selectedTripStay.localWorkLabel}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between rounded-xl bg-[#EFECE6]/70 px-3.5 py-2.5 dark:bg-[#2A2723]/70">
                <span className="text-[#57534E] dark:text-[#A8A29E]">Google Calendar sync</span>
                {syncedIds.stayIds.has(selectedTripStay.stay.id) ? (
                  <SemanticLabel tone="teal">Already synced</SemanticLabel>
                ) : (
                  <SemanticLabel tone="grey">Not yet pushed</SemanticLabel>
                )}
              </div>

              {selectedTripStay.stay.notes && (
                <p className="text-xs leading-relaxed text-[#57534E] dark:text-[#A8A29E]">
                  {selectedTripStay.stay.notes}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E2DDD5] px-5 py-3.5 dark:border-[#332F2A]">
              <button
                type="button"
                onClick={() => handleExportICS([selectedTripStay.trip])}
                className="we-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium"
              >
                <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                Export .ics
              </button>
              <button
                type="button"
                onClick={() => {
                  const targetTrip = selectedTripStay.trip;
                  setSelectedTripStay(null);
                  setTripToPush(targetTrip);
                }}
                className="we-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
              >
                <CalendarPlus className="h-3.5 w-3.5" strokeWidth={1.5} />
                Push to Google Calendar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Selected Google Calendar Event Detail Modal */}
      {selectedGoogleEvent && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="gcal-event-detail-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#161513]/60 p-4 backdrop-blur-xs"
        >
          <div className="we-card w-full max-w-md overflow-hidden">
            <div className="flex items-start justify-between gap-2 border-b border-[#E2DDD5] px-5 py-4 dark:border-[#332F2A]">
              <div className="min-w-0">
                <SemanticLabel tone="teal">Google Calendar Event</SemanticLabel>
                <h2
                  id="gcal-event-detail-title"
                  className="mt-2 font-display text-base font-bold text-[#1C1917] dark:text-[#F5F2EB]"
                >
                  {selectedGoogleEvent.summary}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedGoogleEvent(null)}
                aria-label="Close event details"
                className="rounded-[10px] p-1.5 text-[#57534E] hover:bg-[#EFECE6] dark:text-[#A8A29E] dark:hover:bg-[#2A2723]"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </div>

            <div className="space-y-3 p-5 text-xs">
              {(() => {
                const range = getGoogleEventDateRange(selectedGoogleEvent);
                return (
                  <div className="flex items-center justify-between rounded-xl bg-[#EFECE6]/70 px-3.5 py-2.5 dark:bg-[#2A2723]/70">
                    <span className="text-[#57534E] dark:text-[#A8A29E]">When</span>
                    <span className="font-mono font-semibold tabular-nums text-[#1C1917] dark:text-[#F5F2EB]">
                      {range.startDate}
                      {range.endDateInclusive !== range.startDate
                        ? ` → ${range.endDateInclusive}`
                        : ''}{' '}
                      · {range.startTimeLabel}
                    </span>
                  </div>
                );
              })()}

              {selectedGoogleEvent.location && (
                <div className="flex items-start gap-2 rounded-xl bg-[#EFECE6]/70 px-3.5 py-2.5 dark:bg-[#2A2723]/70">
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2F5D50] dark:text-[#52947E]" strokeWidth={1.5} />
                  <span className="text-[#1C1917] dark:text-[#F5F2EB]">
                    {selectedGoogleEvent.location}
                  </span>
                </div>
              )}

              {selectedGoogleEvent.description && (
                <p className="whitespace-pre-line rounded-xl bg-[#EFECE6]/45 p-3 text-xs leading-relaxed text-[#57534E] dark:bg-[#2A2723]/45 dark:text-[#A8A29E]">
                  {selectedGoogleEvent.description}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2DDD5] px-5 py-3.5 dark:border-[#332F2A]">
              {accessToken ? (
                <button
                  type="button"
                  onClick={() => setEventToDelete(selectedGoogleEvent)}
                  className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#B91C1C]/30 bg-[#B91C1C]/8 px-3 py-2 text-xs font-medium text-[#B91C1C] hover:bg-[#B91C1C]/15 dark:border-[#EF4444]/35 dark:bg-[#EF4444]/10 dark:text-[#EF4444]"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Delete Event
                </button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                {selectedGoogleEvent.htmlLink && (
                  <a
                    href={selectedGoogleEvent.htmlLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="we-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium"
                  >
                    <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.5} />
                    Open in Google
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedGoogleEvent(null)}
                  className="we-btn-secondary px-3.5 py-2 text-xs font-semibold"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Explicit Confirmation Modal before Deleting from Google Calendar */}
      {eventToDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-delete-gcal-title"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-[#161513]/70 p-4 backdrop-blur-xs"
        >
          <div className="we-card w-full max-w-sm overflow-hidden">
            <div className="p-5 space-y-3">
              <h2
                id="confirm-delete-gcal-title"
                className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F2EB]"
              >
                Delete Google Calendar Event?
              </h2>
              <p className="text-xs leading-relaxed text-[#57534E] dark:text-[#A8A29E]">
                Permanently remove{' '}
                <strong className="text-[#1C1917] dark:text-[#F5F2EB]">
                  “{eventToDelete.summary}”
                </strong>{' '}
                from your primary Google Calendar? This action cannot be undone.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-[#E2DDD5] px-5 py-3.5 dark:border-[#332F2A]">
              <button
                type="button"
                onClick={() => setEventToDelete(null)}
                disabled={deletingEvent}
                className="we-btn-secondary px-3.5 py-2 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDeleteEvent()}
                disabled={deletingEvent}
                className="rounded-[10px] bg-[#B91C1C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#991B1B] dark:bg-[#EF4444] dark:hover:bg-[#DC2626] disabled:opacity-60 transition-colors duration-150"
              >
                {deletingEvent ? 'Deleting…' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Push Trip to Google Calendar Confirmation Modal */}
      <PushTripToCalendarModal
        trip={tripToPush}
        existingEvents={googleEvents}
        onClose={() => setTripToPush(null)}
        onEventsCreated={(created) => {
          setGoogleEvents((prev) => [...prev, ...created]);
          setLastSyncedAt(new Date().toISOString());
          setCalendarNotice(
            `Pushed ${created.length} ${created.length === 1 ? 'stay' : 'stays'} to Google Calendar.`
          );
        }}
      />
    </div>
  );
};
