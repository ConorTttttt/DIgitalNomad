import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CalendarCheck,
  CalendarPlus,
  CheckCircle2,
  MapPin,
  RefreshCw,
  X,
} from 'lucide-react';
import type { Trip } from '../../types/nomad';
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
  addDaysToIsoDate,
  buildTripStayCalendarInputs,
  createCalendarEvent,
  GoogleCalendarUnauthorizedError,
  listCalendarEvents,
  loadCachedGoogleCalendarEvents,
  saveCachedGoogleCalendarEvents,
  type GoogleCalendarEvent,
} from '../../services/googleCalendarService';
import { SemanticLabel } from '../shared/StatusText';

export const GoogleGLogo: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <svg
    className={className}
    viewBox="0 0 48 48"
    aria-hidden="true"
    focusable="false"
  >
    <path
      fill="#EA4335"
      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
    />
    <path
      fill="#4285F4"
      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
    />
    <path
      fill="#FBBC05"
      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
    />
    <path
      fill="#34A853"
      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
    />
  </svg>
);

interface PushTripToCalendarModalProps {
  trip: Trip | null;
  onClose: () => void;
  existingEvents?: GoogleCalendarEvent[];
  onEventsCreated?: (created: GoogleCalendarEvent[]) => void;
}

export const PushTripToCalendarModal: React.FC<PushTripToCalendarModalProps> = ({
  trip,
  onClose,
  existingEvents,
  onEventsCreated,
}) => {
  const [accessToken, setAccessToken] = useState<string | null>(() => getCalendarAccessToken());
  const [accountEmail, setAccountEmail] = useState<string | null>(() => getCalendarAccountEmail());
  const [checkingExisting, setCheckingExisting] = useState(false);
  const [remoteEvents, setRemoteEvents] = useState<GoogleCalendarEvent[]>(existingEvents || []);
  const [connecting, setConnecting] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [tokenExpired, setTokenExpired] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  useEffect(() => {
    return subscribeCalendarToken(({ accessToken: nextToken, email }) => {
      setAccessToken(nextToken);
      setAccountEmail(email);
    });
  }, []);

  useEffect(() => {
    if (!trip) return;
    setError(null);
    setSuccessNotice(null);
    setTokenExpired(false);

    if (existingEvents && existingEvents.length > 0) {
      setRemoteEvents(existingEvents);
    } else {
      setRemoteEvents(loadCachedGoogleCalendarEvents().events);
    }
  }, [trip, existingEvents]);

  // When connected, fetch the trip's date span from Google Calendar so duplicate detection is exact
  useEffect(() => {
    if (!trip || !accessToken || trip.stays.length === 0) return;

    let cancelled = false;
    const sortedStarts = trip.stays.map((s) => s.arrivalDate).sort();
    const sortedEnds = trip.stays.map((s) => s.departureDate).sort();
    const minDate = addDaysToIsoDate(sortedStarts[0], -2);
    const maxDate = addDaysToIsoDate(sortedEnds[sortedEnds.length - 1], 3);

    setCheckingExisting(true);
    void listCalendarEvents(
      accessToken,
      `${minDate}T00:00:00Z`,
      `${maxDate}T23:59:59Z`
    )
      .then((events) => {
        if (cancelled) return;
        setRemoteEvents(events);
        setTokenExpired(false);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof GoogleCalendarUnauthorizedError) {
          clearCalendarAccessToken();
          setTokenExpired(true);
          setError(err.message);
        } else {
          setError(err instanceof Error ? err.message : 'Unable to check existing calendar events.');
        }
      })
      .finally(() => {
        if (!cancelled) setCheckingExisting(false);
      });

    return () => {
      cancelled = true;
    };
  }, [trip, accessToken]);

  if (!trip) return null;

  const { toCreate, alreadySyncedCount } = buildTripStayCalendarInputs(trip, remoteEvents);

  const handleConnect = async () => {
    setConnecting(true);
    setError(null);
    try {
      const res = await connectGoogleCalendar();
      setAccessToken(res.accessToken);
      setAccountEmail(res.email);
      setTokenExpired(false);
    } catch (err) {
      setError(formatFirestoreErrorMessage(err));
    } finally {
      setConnecting(false);
    }
  };

  const handleConfirmPush = async () => {
    if (!accessToken) return;
    setPushing(true);
    setError(null);
    const created: GoogleCalendarEvent[] = [];

    try {
      for (const payload of toCreate) {
        const ev = await createCalendarEvent(accessToken, payload);
        created.push(ev);
      }

      if (created.length > 0) {
        const merged = [...remoteEvents, ...created];
        setRemoteEvents(merged);
        const existingCache = loadCachedGoogleCalendarEvents().events;
        const cacheMap = new Map<string, GoogleCalendarEvent>();
        for (const item of existingCache) cacheMap.set(item.id, item);
        for (const item of created) cacheMap.set(item.id, item);
        saveCachedGoogleCalendarEvents(Array.from(cacheMap.values()));
        onEventsCreated?.(created);
      }

      setSuccessNotice(
        created.length === 1
          ? `Added 1 stay from "${trip.name}" to your primary Google Calendar.`
          : `Added ${created.length} stays from "${trip.name}" to your primary Google Calendar.`
      );
    } catch (err) {
      if (err instanceof GoogleCalendarUnauthorizedError) {
        clearCalendarAccessToken();
        setTokenExpired(true);
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Could not push trip to Google Calendar.');
      }
    } finally {
      setPushing(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="push-trip-gcal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#161513]/60 p-4 backdrop-blur-xs"
    >
      <div className="we-card w-full max-w-lg overflow-hidden">
        <div className="flex items-start justify-between gap-3 border-b border-[#E2DDD5] px-5 py-4 dark:border-[#332F2A]">
          <div className="min-w-0">
            <h2
              id="push-trip-gcal-title"
              className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F2EB] flex items-center gap-2"
            >
              <CalendarPlus className="h-4 w-4 text-[#C2410C] dark:text-[#EA580C]" strokeWidth={1.5} />
              Push Trip to Google Calendar
            </h2>
            <p className="mt-0.5 text-xs text-[#57534E] dark:text-[#A8A29E] truncate">
              {trip.name}
              {accountEmail ? ` · ${accountEmail}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-[10px] p-1.5 text-[#57534E] hover:bg-[#EFECE6] hover:text-[#1C1917] dark:text-[#A8A29E] dark:hover:bg-[#2A2723] dark:hover:text-[#F5F2EB]"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[10px] border border-[#B45309]/25 bg-[#B45309]/10 px-3 py-2.5 text-xs text-[#B45309] dark:border-[#F59E0B]/30 dark:bg-[#F59E0B]/15 dark:text-[#F59E0B]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
              <div className="space-y-2">
                <p>{error}</p>
                {tokenExpired && (
                  <button
                    type="button"
                    onClick={() => void handleConnect()}
                    disabled={connecting}
                    className="we-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold"
                  >
                    <GoogleGLogo className="h-3.5 w-3.5" />
                    {connecting ? 'Reconnecting…' : 'Reconnect Google Calendar'}
                  </button>
                )}
              </div>
            </div>
          )}

          {successNotice && (
            <div className="flex items-start gap-2 rounded-[10px] border border-[#2F5D50]/25 bg-[#2F5D50]/10 px-3 py-2.5 text-xs font-medium text-[#2F5D50] dark:border-[#52947E]/30 dark:bg-[#52947E]/15 dark:text-[#52947E]">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
              <span>{successNotice}</span>
            </div>
          )}

          {!accessToken ? (
            <div className="space-y-3 rounded-xl border border-[#E2DDD5] bg-[#F7F5F0] p-4 dark:border-[#332F2A] dark:bg-[#161513]">
              <p className="text-xs leading-relaxed text-[#57534E] dark:text-[#A8A29E]">
                Connect your Google account with Calendar permission to add these trip stays to your
                primary Google Calendar. Your Calendar events stay in local browser cache only and are
                never written to Firestore.
              </p>
              {isFirebaseConfigured ? (
                <button
                  type="button"
                  onClick={() => void handleConnect()}
                  disabled={connecting}
                  className="we-btn-secondary inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold"
                >
                  <GoogleGLogo className="h-4 w-4" />
                  {connecting
                    ? 'Connecting…'
                    : tokenExpired
                      ? 'Reconnect Google Calendar'
                      : 'Sign in with Google'}
                </button>
              ) : (
                <p className="text-xs text-[#B45309] dark:text-[#F59E0B]">
                  Firebase Authentication is not configured in this environment.
                </p>
              )}
            </div>
          ) : checkingExisting ? (
            <div className="flex items-center gap-2 py-4 text-xs text-[#57534E] dark:text-[#A8A29E]">
              <RefreshCw className="h-4 w-4 animate-spin text-[#2F5D50] dark:text-[#52947E]" strokeWidth={1.5} />
              Checking your primary Google Calendar for already-synced stays…
            </div>
          ) : trip.stays.length === 0 ? (
            <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
              This trip has no destination stays yet. Add at least one stop before pushing to Google Calendar.
            </p>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#1C1917] dark:text-[#F5F2EB]">
                  Review stays to add to your primary Google Calendar:
                </p>
                {alreadySyncedCount > 0 && (
                  <SemanticLabel tone="teal">
                    {alreadySyncedCount} already synced (skipped)
                  </SemanticLabel>
                )}
              </div>

              {toCreate.length === 0 ? (
                <div className="flex items-center gap-2 rounded-xl border border-[#2F5D50]/25 bg-[#2F5D50]/10 px-3.5 py-3 text-xs text-[#2F5D50] dark:border-[#52947E]/30 dark:bg-[#52947E]/15 dark:text-[#52947E]">
                  <CalendarCheck className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                  <span>
                    All {trip.stays.length} stay{trip.stays.length === 1 ? '' : 's'} in this trip are
                    already synced to your Google Calendar — no duplicates will be created.
                  </span>
                </div>
              ) : (
                <ul className="space-y-2">
                  {toCreate.map((item) => (
                    <li
                      key={item.nomadStayId || item.summary}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2DDD5] bg-[#F7F5F0] px-3.5 py-2.5 dark:border-[#332F2A] dark:bg-[#161513]"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#1C1917] dark:text-[#F5F2EB] truncate">
                          {item.summary}
                        </p>
                        {item.location && (
                          <p className="mt-0.5 flex items-center gap-1 text-[11px] text-[#57534E] dark:text-[#A8A29E]">
                            <MapPin className="h-3 w-3 shrink-0" strokeWidth={1.5} />
                            {item.location}
                          </p>
                        )}
                      </div>
                      <span className="font-mono text-[11px] tabular-nums text-[#C2410C] dark:text-[#EA580C]">
                        {item.startDate} → {item.endDate}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E2DDD5] px-5 py-3.5 dark:border-[#332F2A]">
          <button
            type="button"
            onClick={onClose}
            className="we-btn-secondary px-4 py-2 text-xs font-medium"
          >
            {successNotice ? 'Done' : 'Cancel'}
          </button>
          {accessToken && toCreate.length > 0 && !successNotice && (
            <button
              type="button"
              onClick={() => void handleConfirmPush()}
              disabled={pushing || checkingExisting}
              className="we-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs disabled:opacity-60"
            >
              <CalendarPlus className="h-3.5 w-3.5" strokeWidth={1.5} />
              {pushing
                ? 'Pushing…'
                : `Confirm & Push ${toCreate.length} ${toCreate.length === 1 ? 'Stay' : 'Stays'}`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
