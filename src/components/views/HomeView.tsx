import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  Briefcase,
  Calendar,
  CheckSquare,
  Clock,
  Dumbbell,
  Home,
  Link2,
  ShieldCheck,
  Square,
  Wallet,
} from 'lucide-react';
import { useNomad } from '../../context/NomadContext';
import { convertWorkingHours } from '../../utils/timezoneEngine';
import { calculateLifestylePlanMonthlyTotal, convertCurrency, formatMoney } from '../../utils/budgetEngine';
import { calculateNights, validateTripAdvisories } from '../../utils/tripValidator';
import { climateTone, DestinationVisual, SemanticLabel } from '../shared/StatusText';

export type NavSection = 'home' | 'explore' | 'saved' | 'trips' | 'profile';

interface HomeViewProps {
  onNavigate: (section: NavSection) => void;
  onOpenQuickSave: () => void;
  onOpenDestination: (destinationId: string) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  onNavigate,
  onOpenQuickSave,
  onOpenDestination,
}) => {
  const { state, allDestinations, updateStayInTrip } = useNomad();
  const { preferences, trips, savedPlaces, lifestylePlans, exchangeRates } = state;

  const activeTrip = trips[0];
  const primaryStay = activeTrip?.stays[0];
  const primaryDest = useMemo(
    () =>
      allDestinations.find((d) => d.id === primaryStay?.destinationId) ||
      allDestinations.find((d) => d.id === 'chiang-mai') ||
      allDestinations[0],
    [allDestinations, primaryStay]
  );

  const todayISO = new Date().toISOString().slice(0, 10);
  const workHoursToday = useMemo(
    () =>
      convertWorkingHours({
        employerTimeZone: preferences.employerTimeZone,
        destinationTimeZone: primaryDest.timeZone,
        workStart: preferences.workStartTime,
        workEnd: preferences.workEndTime,
        dateISO: todayISO,
        maxLocalFinishTime: preferences.maxLocalFinishTime,
      }),
    [preferences, primaryDest, todayISO]
  );

  const activePlan = lifestylePlans.find((p) => p.id === primaryStay?.lifestylePlanId);
  const estimatedMonthly = activePlan
    ? calculateLifestylePlanMonthlyTotal(activePlan, preferences.preferredCurrency, exchangeRates).total
    : primaryStay?.estimatedMonthlyBudgetGBP ?? 0;

  const actualSpendTotal = useMemo(() => {
    if (!activeTrip) return 0;
    return Math.round(
      activeTrip.expenses.reduce(
        (sum, exp) =>
          sum + convertCurrency(exp.amount, exp.currency, preferences.preferredCurrency, exchangeRates),
        0
      )
    );
  }, [activeTrip, preferences.preferredCurrency, exchangeRates]);

  const tripAdvisories = useMemo(() => {
    if (!activeTrip) return [];
    return validateTripAdvisories({
      trip: activeTrip,
      destinations: allDestinations,
      savedPlaces,
      lifestylePlans,
      prefs: preferences,
      rates: exchangeRates,
    });
  }, [activeTrip, allDestinations, savedPlaces, lifestylePlans, preferences, exchangeRates]);

  const daysUntilDeparture = useMemo(() => {
    if (!primaryStay) return null;
    const diff = calculateNights(todayISO, primaryStay.arrivalDate);
    return diff;
  }, [primaryStay, todayISO]);

  const stayMonth = primaryStay ? Number(primaryStay.arrivalDate.split('-')[1]) : new Date().getMonth() + 1;
  const seasonEntry = primaryDest.monthlyClimate.find((m) => m.month === stayMonth);
  const seasonMeta = climateTone(seasonEntry?.status || 'unknown');

  const checklist = primaryStay?.checklist || [];
  const completedCount = checklist.filter((c) => c.completed).length;

  const accomPlace = savedPlaces.find((p) => p.id === primaryStay?.accommodationPlaceId);
  const cwPlace = savedPlaces.find((p) => p.id === primaryStay?.coworkingPlaceId);
  const gymPlace = savedPlaces.find((p) => p.id === primaryStay?.gymPlaceId);

  const toggleChecklistItem = (itemId: string) => {
    if (!activeTrip || !primaryStay) return;
    const updated = primaryStay.checklist.map((item) =>
      item.id === itemId ? { ...item, completed: !item.completed } : item
    );
    updateStayInTrip(activeTrip.id, primaryStay.id, { checklist: updated });
  };

  return (
    <div className="space-y-6">
      {/* Hero Banner / Current & Next Base */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-7 flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#111B2E]">
          <div>
            <p className="text-xs font-medium text-teal-700 dark:text-teal-400">
              {preferences.name} · {preferences.countryOfResidence} remote schedule ({preferences.employerTimeZone})
            </p>
            <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
              {primaryStay ? `Next base: ${primaryDest.city}, ${primaryDest.country}` : `Explore your next remote base`}
            </h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
              {activeTrip
                ? `${activeTrip.name} · ${primaryStay?.arrivalDate} to ${primaryStay?.departureDate} (${calculateNights(primaryStay?.arrivalDate || '', primaryStay?.departureDate || '')} nights).`
                : 'Plan destinations, remote working hours, saved apartments, coworking spaces, gyms, and realistic monthly lifestyle budgets.'}
            </p>

            <div className="mt-5 grid grid-cols-1 gap-3 border-y border-slate-100 py-3.5 sm:grid-cols-3 dark:border-slate-800">
              <div>
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Active lifestyle plan
                </p>
                <p className="mt-0.5 text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {activePlan ? activePlan.name : 'Not assigned yet'}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Connectivity &amp; base
                </p>
                <p className="mt-0.5 text-xs font-semibold text-slate-900 dark:text-white">
                  {primaryDest.typicalDownloadMbps
                    ? `~${primaryDest.typicalDownloadMbps} Mbps typical fibre`
                    : 'Internet speed unverified'}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Remote schedule note
                </p>
                <p className="mt-0.5 text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {workHoursToday.compatibleWithMaxFinish
                    ? 'Fits target finish time'
                    : `Finishes ${workHoursToday.localEnd} (late)`}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onOpenQuickSave}
              className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-700 transition-colors"
            >
              <Link2 className="h-4 w-4" />
              Quick Save Link
            </button>
            <button
              type="button"
              onClick={() => onOpenDestination(primaryDest.id)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Open {primaryDest.city} Profile
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('trips')}
              className="rounded-xl px-3 py-2.5 text-sm font-medium text-teal-700 hover:bg-teal-50 dark:text-teal-400 dark:hover:bg-teal-950/40"
            >
              Open Trips &amp; Plans
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => onOpenDestination(primaryDest.id)}
            className="group block h-full w-full text-left"
            aria-label={`View ${primaryDest.city} destination profile`}
          >
            <DestinationVisual destination={primaryDest} className="h-56 lg:h-full min-h-[240px]" />
          </button>
        </div>
      </section>

      {/* 4-Column Key Operational Metrics */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111B2E]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Today’s local work hours ({primaryDest.city})</span>
            <Clock className="h-4 w-4 text-teal-600" />
          </div>
          <p className="mt-2 font-mono text-xl font-bold text-slate-900 dark:text-white tabular-nums">
            {workHoursToday.localStart}–{workHoursToday.localEnd}
            {workHoursToday.crossesMidnight ? ' (+1d)' : ''}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {preferences.workStartTime}–{preferences.workEndTime} ({workHoursToday.employerOffsetLabel}) → {workHoursToday.destinationOffsetLabel}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111B2E]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Monthly target vs planned</span>
            <Wallet className="h-4 w-4 text-teal-600" />
          </div>
          <p className="mt-2 font-mono text-xl font-bold text-slate-900 dark:text-white tabular-nums">
            {formatMoney(estimatedMonthly, preferences.preferredCurrency)}
            <span className="text-sm font-normal text-slate-400">
              {' '}/ {formatMoney(preferences.monthlyBudget, preferences.preferredCurrency)}
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Actual trip spend logged: {formatMoney(actualSpendTotal, preferences.preferredCurrency)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111B2E]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Trip countdown &amp; season</span>
            <Calendar className="h-4 w-4 text-teal-600" />
          </div>
          <p className="mt-2 font-mono text-xl font-bold text-slate-900 dark:text-white tabular-nums">
            {daysUntilDeparture !== null && daysUntilDeparture > 0
              ? `${daysUntilDeparture} days`
              : primaryStay
                ? 'Active / scheduled'
                : 'No trip scheduled'}
          </p>
          <div className="mt-1.5 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <SemanticLabel tone={seasonMeta.tone}>{seasonMeta.label}</SemanticLabel>
            <span className="truncate">{seasonEntry?.reason || 'Check seasonal calendar'}</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111B2E]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Saved places &amp; readiness</span>
            <Bookmark className="h-4 w-4 text-teal-600" />
          </div>
          <p className="mt-2 font-mono text-xl font-bold text-slate-900 dark:text-white tabular-nums">
            {savedPlaces.length} places
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {completedCount}/{checklist.length} readiness checks complete
          </p>
        </div>
      </section>

      {/* Core Setup Status Strip (Accommodation, Coworking, Gym, Visa) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111B2E]">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Living &amp; working setup for {primaryDest.city}
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('saved')}
            className="text-xs font-medium text-teal-700 hover:underline dark:text-teal-400"
          >
            Manage saved places
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <Home className="h-3.5 w-3.5 text-teal-600" /> Accommodation
            </div>
            <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
              {accomPlace ? accomPlace.name : 'Not assigned'}
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {accomPlace ? `${accomPlace.status} · ${accomPlace.price ? formatMoney(accomPlace.price, accomPlace.priceCurrency) : 'Price unknown'}` : 'Shortlist apartments in Saved'}
            </p>
          </div>

          <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <Briefcase className="h-3.5 w-3.5 text-indigo-600" /> Coworking
            </div>
            <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
              {cwPlace ? cwPlace.name : 'Not assigned'}
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {cwPlace?.openingHours || 'Verify hours match UK shift'}
            </p>
          </div>

          <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <Dumbbell className="h-3.5 w-3.5 text-amber-600" /> Gym
            </div>
            <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
              {gymPlace ? gymPlace.name : 'Not assigned'}
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {gymPlace?.openingHours || 'Shortlist gyms in Saved'}
            </p>
          </div>

          <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" /> Visa &amp; Remote Work
            </div>
            <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white capitalize">
              {(primaryStay?.visaStatus || 'not_checked').replace(/_/g, ' ')}
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {primaryDest.immigration.digitalNomadVisaAvailable === true
                ? primaryDest.immigration.digitalNomadVisaName || 'Digital nomad visa available'
                : 'Verify official immigration portal'}
            </p>
          </div>
        </div>
      </section>

      {/* Bottom 2-Column Split: Readiness Checklist & Advisory Reminders / Upcoming Stops */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Destination Readiness Checklist */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111B2E]">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Destination readiness checklist ({primaryDest.city})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {completedCount} of {checklist.length} essential remote-work travel checks complete
              </p>
            </div>
            <span className="font-mono text-sm font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
              {checklist.length ? Math.round((completedCount / checklist.length) * 100) : 0}%
            </span>
          </div>

          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full bg-teal-600 transition-all"
              style={{ width: `${checklist.length ? (completedCount / checklist.length) * 100 : 0}%` }}
            />
          </div>

          <div className="mt-4 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {checklist.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => toggleChecklistItem(item.id)}
                className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors"
              >
                {item.completed ? (
                  <CheckSquare className="h-4 w-4 shrink-0 text-teal-600" />
                ) : (
                  <Square className="h-4 w-4 shrink-0 text-slate-400" />
                )}
                <span
                  className={
                    item.completed
                      ? 'text-slate-400 line-through dark:text-slate-500'
                      : 'text-slate-800 dark:text-slate-200 font-medium'
                  }
                >
                  {item.label}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Important Reminders & Upcoming Destinations */}
        <div className="lg:col-span-5 space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111B2E]">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Advisory reminders ({tripAdvisories.length})
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('trips')}
                className="text-xs font-medium text-teal-700 hover:underline dark:text-teal-400"
              >
                Review itinerary
              </button>
            </div>
            {tripAdvisories.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                No trip warnings detected right now.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                {tripAdvisories.slice(0, 4).map((w) => (
                  <li key={w.id} className="py-2.5 first:pt-0 last:pb-0">
                    <div className="flex items-start gap-2">
                      <AlertTriangle
                        className={`h-4 w-4 shrink-0 mt-0.5 ${
                          w.severity === 'high' ? 'text-red-600' : 'text-amber-600'
                        }`}
                      />
                      <div>
                        <p className="text-xs font-semibold text-slate-900 dark:text-white">{w.title}</p>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                          {w.explanation}
                        </p>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111B2E]">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Upcoming stops</h2>
              <button
                type="button"
                onClick={() => onNavigate('explore')}
                className="text-xs font-medium text-teal-700 hover:underline dark:text-teal-400"
              >
                Discover more
              </button>
            </div>
            <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
              {(activeTrip?.stays || []).map((stay) => (
                <button
                  key={stay.id}
                  type="button"
                  onClick={() => onOpenDestination(stay.destinationId)}
                  className="flex w-full items-center justify-between py-2.5 text-left hover:text-teal-700 dark:hover:text-teal-400"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {stay.city}, {stay.country}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {stay.arrivalDate} → {stay.departureDate} ({calculateNights(stay.arrivalDate, stay.departureDate)} nights)
                    </p>
                  </div>
                  <ArrowRight className="h-4 w-4 text-slate-400" />
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
