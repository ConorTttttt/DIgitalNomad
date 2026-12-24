import React, { useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useNomad } from '../../context/NomadContext';
import type { Destination, SavedPlace, Trip } from '../../types/nomad';
import { convertCurrency, formatMoney } from '../../utils/budgetEngine';
import { isPlaceToStay } from '../../utils/cityMap';
import { calculateStayCost, createStay, suggestStayDates } from '../../utils/stayPlanning';
import { calculateNights, validateTripAdvisories } from '../../utils/tripValidator';
import { Dialog, Field, INPUT, MUTED, SAGE, STRONG, WARNING } from '../shared/formParts';

const NEW_TRIP = '';

export const PlanStayModal: React.FC<{
  destination: Destination;
  /** Saved places in the city. */
  places: SavedPlace[];
  accommodationId?: string;
  onClose: () => void;
}> = ({ destination, places, accommodationId, onClose }) => {
  const { state, allDestinations, upsertTrip } = useNomad();
  const { trips, lifestylePlans, preferences, exchangeRates } = state;
  // A demonstration trip is never chosen for you
  const firstTrip = trips.find((t) => !t.isDemonstration);
  const [tripId, setTripId] = useState(firstTrip?.id ?? NEW_TRIP);
  const [tripName, setTripName] = useState(`${destination.city} trip`);
  const [dates, setDates] = useState(() => suggestStayDates(firstTrip));
  const [stayId, setStayId] = useState(accommodationId ?? '');
  const [savedTo, setSavedTo] = useState('');

  const trip = trips.find((t) => t.id === tripId);
  const nights = calculateNights(dates.arrival, dates.departure);
  const validDates = dates.arrival !== '' && dates.departure > dates.arrival;
  const stays = places.filter(isPlaceToStay);
  const accommodation = stays.find((p) => p.id === stayId);
  const cost = accommodation && validDates ? calculateStayCost(accommodation, nights) : null;

  const draftTrip = useMemo<Trip>(() => {
    const now = new Date().toISOString();
    const stay = createStay(destination, dates.arrival, dates.departure, lifestylePlans, stayId || undefined);
    const base: Trip = trip ?? {
      id: `trip-${crypto.randomUUID()}`,
      name: tripName.trim() || `${destination.city} trip`,
      stays: [],
      expenses: [],
      createdAt: now,
      updatedAt: now,
    };
    return { ...base, stays: [...base.stays, stay] };
  }, [destination, dates, lifestylePlans, stayId, trip, tripName]);

  // Only what adding this stay changes, not problems the trip already has
  const seriousWarnings = (checked: Trip) =>
    validateTripAdvisories({
      trip: checked,
      destinations: allDestinations,
      savedPlaces: state.savedPlaces,
      lifestylePlans,
      prefs: preferences,
      rates: exchangeRates,
      visaLogs: state.visaLogs,
    }).filter((w) => w.severity === 'high');
  const existing = new Set(trip ? seriousWarnings(trip).map((w) => w.id + w.title) : []);
  const warnings = validDates ? seriousWarnings(draftTrip).filter((w) => !existing.has(w.id + w.title)) : [];

  if (savedTo) {
    return (
      <Dialog title="Stay added" onClose={onClose}>
        <p role="status" className={`text-sm ${STRONG}`}>
          {destination.city} is now in <strong>{savedTo}</strong>, {dates.arrival} to {dates.departure}. Open Trips to add
          transport, coworking and your checklist.
        </p>
        <div className="flex justify-end">
          <button type="button" onClick={onClose} className="we-btn-primary px-4 py-2 text-xs">
            Done
          </button>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog title={`Plan a stay in ${destination.city}`} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!validDates) return;
          upsertTrip(draftTrip);
          setSavedTo(draftTrip.name);
        }}
        className="grid grid-cols-1 gap-3 sm:grid-cols-2"
      >
        <Field label="Trip" className={trip ? 'sm:col-span-2' : ''}>
          <select
            value={tripId}
            onChange={(e) => {
              setTripId(e.target.value);
              setDates(suggestStayDates(trips.find((t) => t.id === e.target.value)));
            }}
            className={INPUT}
          >
            {trips.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
                {t.isDemonstration ? ' (demo)' : ''}
              </option>
            ))}
            <option value={NEW_TRIP}>New trip…</option>
          </select>
        </Field>
        {!trip && (
          <Field label="Trip name">
            <input required maxLength={100} value={tripName} onChange={(e) => setTripName(e.target.value)} className={INPUT} />
          </Field>
        )}
        <Field label="Arrive">
          <input type="date" required value={dates.arrival} onChange={(e) => setDates((d) => ({ ...d, arrival: e.target.value }))} className={`${INPUT} font-mono`} />
        </Field>
        <Field label="Leave">
          <input type="date" required value={dates.departure} onChange={(e) => setDates((d) => ({ ...d, departure: e.target.value }))} className={`${INPUT} font-mono`} />
        </Field>
        <Field label="Where you’ll stay" className="sm:col-span-2">
          <select value={stayId} onChange={(e) => setStayId(e.target.value)} className={INPUT}>
            <option value="">Decide later</option>
            {stays.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>

        <div className="space-y-2 text-xs sm:col-span-2">
          {!validDates ? (
            <p className={WARNING}>Choose a leaving date after you arrive.</p>
          ) : (
            <p className={MUTED}>
              <span className="font-mono tabular-nums">{nights}</span> {nights === 1 ? 'night' : 'nights'}
              {accommodation && !cost && ' · Stay cost unknown'}
              {cost && (
                <>
                  {' · '}
                  <strong className={`font-mono tabular-nums ${SAGE}`}>
                    ~
                    {formatMoney(
                      convertCurrency(cost.total, cost.currency, preferences.preferredCurrency, exchangeRates),
                      preferences.preferredCurrency
                    )}
                  </strong>{' '}
                  estimated for the stay
                </>
              )}
            </p>
          )}
          {warnings.map((w) => (
            <p key={w.id} className={`flex items-start gap-2 ${WARNING}`}>
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
              <span>
                <strong>{w.title}.</strong> {w.explanation}
              </span>
            </p>
          ))}
        </div>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <button type="button" onClick={onClose} className="we-btn-secondary px-3.5 py-2 text-xs">
            Cancel
          </button>
          <button type="submit" disabled={!validDates} className="we-btn-primary px-4 py-2 text-xs disabled:opacity-60">
            Add to trip
          </button>
        </div>
      </form>
    </Dialog>
  );
};
