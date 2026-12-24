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
import { evaluateDestinationMatch } from '../../utils/destinationScoring';
import { documentStatuses } from '../../utils/beenList';
import { todayISO as localToday } from '../../utils/stayPlanning';
import { calculateNights, validateTripAdvisories } from '../../utils/tripValidator';
import { documentStatusLabel } from './trips/DocumentsPanel';
import { climateTone, DestinationVisual, SemanticLabel } from '../shared/StatusText';

export type NavSection = 'home' | 'explore' | 'saved' | 'trips' | 'calendar' | 'profile';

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
  const { preferences, trips, savedPlaces, lifestylePlans, exchangeRates, visaLogs, travelDocuments } = state;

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

  const stayMonth = primaryStay
    ? Number(primaryStay.arrivalDate.split('-')[1])
    : new Date().getMonth() + 1;

  const primaryMatch = useMemo(
    () => evaluateDestinationMatch(primaryDest, preferences, exchangeRates, stayMonth),
    [primaryDest, preferences, exchangeRates, stayMonth]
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
      visaLogs,
    });
  }, [activeTrip, allDestinations, savedPlaces, lifestylePlans, preferences, exchangeRates, visaLogs]);
  const expiring = documentStatuses(travelDocuments, trips, localToday()).filter((d) => d.level !== 'ok');

  const daysUntilDeparture = useMemo(() => {
    if (!primaryStay) return null;
    return calculateNights(todayISO, primaryStay.arrivalDate);
  }, [primaryStay, todayISO]);

  const seasonEntry = primaryDest.monthlyClimate.find((m) => m.month === stayMonth);
  const seasonMeta = climateTone(seasonEntry?.status || 'unknown');

  const checklist = primaryStay?.checklist || [];
  const completedCount = checklist.filter((c) => c.completed).length;
  const readinessPct = checklist.length ? Math.round((completedCount / checklist.length) * 100) : 0;

  const accomPlace = savedPlaces.find((p) => p.id === primaryStay?.accommodationPlaceId);
  const cwPlace = savedPlaces.find((p) => p.id === primaryStay?.coworkingPlaceId);
  const gymPlace = savedPlaces.find((p) => p.id === primaryStay?.gymPlaceId);

  const heroTags = [
    seasonMeta.label,
    primaryDest.typicalDownloadMbps ? `${primaryDest.typicalDownloadMbps} Mbps` : null,
    primaryDest.immigration.digitalNomadVisaAvailable ? 'Nomad visa' : null,
  ].filter(Boolean) as string[];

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
        <div className="we-card lg:col-span-7 flex flex-col justify-between p-6">
          <div>
            <p className="text-xs font-medium text-[#2F5D50] dark:text-[#52947E]">
              {preferences.name} · {preferences.countryOfResidence} remote schedule ({preferences.employerTimeZone})
            </p>
            <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-[#1C1917] dark:text-[#F5F2EB] sm:text-3xl">
              {primaryStay
                ? `Next base: ${primaryDest.city}, ${primaryDest.country}`
                : 'Explore your next remote base'}
            </h1>
            <p className="mt-2 text-sm text-[#57534E] dark:text-[#A8A29E] leading-relaxed max-w-2xl">
              {activeTrip ? (
                <>
                  {activeTrip.name} ·{' '}
                  <span className="font-mono tabular-nums">
                    {primaryStay?.arrivalDate} to {primaryStay?.departureDate} (
                    {calculateNights(primaryStay?.arrivalDate || '', primaryStay?.departureDate || '')} nights)
                  </span>
                  .
                </>
              ) : (
                'Plan destinations, remote working hours, saved apartments, coworking spaces, gyms, and realistic monthly lifestyle budgets.'
              )}
            </p>

            <div className="mt-5 grid grid-cols-1 gap-3 border-y border-[#E2DDD5] py-3.5 sm:grid-cols-3 dark:border-[#332F2A]">
              <div>
                <p className="text-[11px] font-medium text-[#57534E] dark:text-[#A8A29E]">
                  Active lifestyle plan
                </p>
                <p className="mt-0.5 text-xs font-semibold text-[#1C1917] dark:text-[#F5F2EB] truncate">
                  {activePlan ? activePlan.name : 'Not assigned yet'}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-[#57534E] dark:text-[#A8A29E]">
                  Connectivity &amp; base
                </p>
                <p className="mt-0.5 font-mono text-xs font-semibold text-[#1C1917] dark:text-[#F5F2EB] tabular-nums">
                  {primaryDest.typicalDownloadMbps
                    ? `~${primaryDest.typicalDownloadMbps} Mbps fibre`
                    : 'Speed unverified'}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-[#57534E] dark:text-[#A8A29E]">
                  Remote schedule note
                </p>
                <p className="mt-0.5 text-xs font-semibold text-[#1C1917] dark:text-[#F5F2EB] truncate">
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
              className="we-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-sm"
            >
              <Link2 className="h-4 w-4" strokeWidth={1.5} />
              Quick Save Link
            </button>
            <button
              type="button"
              onClick={() => onOpenDestination(primaryDest.id)}
              className="we-btn-secondary inline-flex items-center gap-1.5 px-4 py-2.5 text-sm"
            >
              Open {primaryDest.city} Profile
              <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('trips')}
              className="rounded-[10px] px-3 py-2.5 text-sm font-medium text-[#2F5D50] hover:bg-[#2F5D50]/10 dark:text-[#52947E] dark:hover:bg-[#52947E]/15 transition-colors duration-150 ease-out"
            >
              Open Trips &amp; Plans
            </button>
          </div>
        </div>

        {/* Full-bleed Immersive Overlay Destination Card */}
        <div className="we-card lg:col-span-5 overflow-hidden p-0">
          <button
            type="button"
            onClick={() => onOpenDestination(primaryDest.id)}
            className="group block h-full w-full text-left"
            aria-label={`View ${primaryDest.city} destination profile`}
          >
            <DestinationVisual
              destination={primaryDest}
              className="h-60 lg:h-full min-h-[250px]"
              matchScore={primaryMatch.score}
              cappedByRisk={primaryMatch.cappedByRisk}
              tags={heroTags}
              topLeftBadge={
                <span className="rounded-full border border-white/25 bg-[#161513]/45 px-2.5 py-1 text-[11px] font-medium text-[#F5F2EB] backdrop-blur-md">
                  {primaryStay ? 'Active Stay' : 'Featured Base'}
                </span>
              }
            />
          </button>
        </div>
      </section>

      {/* 4-Column Key Operational Metrics */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="we-card p-4">
          <div className="flex items-center justify-between text-xs text-[#57534E] dark:text-[#A8A29E]">
            <span>Today’s local work hours ({primaryDest.city})</span>
            <Clock className="h-4 w-4 text-[#2F5D50] dark:text-[#52947E]" strokeWidth={1.5} />
          </div>
          <p className="mt-2 font-mono text-xl font-bold text-[#1C1917] dark:text-[#F5F2EB] tabular-nums">
            {workHoursToday.localStart}–{workHoursToday.localEnd}
            {workHoursToday.crossesMidnight ? ' (+1d)' : ''}
          </p>
          <p className="mt-1 font-mono text-[11px] text-[#57534E] dark:text-[#A8A29E] tabular-nums">
            {preferences.workStartTime}–{preferences.workEndTime} ({workHoursToday.employerOffsetLabel}) → {workHoursToday.destinationOffsetLabel}
          </p>
        </div>

        <div className="we-card p-4">
          <div className="flex items-center justify-between text-xs text-[#57534E] dark:text-[#A8A29E]">
            <span>Monthly target vs planned</span>
            <Wallet className="h-4 w-4 text-[#2F5D50] dark:text-[#52947E]" strokeWidth={1.5} />
          </div>
          <p className="mt-2 font-mono text-xl font-bold text-[#1C1917] dark:text-[#F5F2EB] tabular-nums">
            {formatMoney(estimatedMonthly, preferences.preferredCurrency)}
            <span className="text-sm font-normal text-[#57534E] dark:text-[#A8A29E]">
              {' '}/ {formatMoney(preferences.monthlyBudget, preferences.preferredCurrency)}
            </span>
          </p>
          <p className="mt-1 text-xs text-[#57534E] dark:text-[#A8A29E] font-mono tabular-nums">
            Actual spend: {formatMoney(actualSpendTotal, preferences.preferredCurrency)}
          </p>
        </div>

        <div className="we-card p-4">
          <div className="flex items-center justify-between text-xs text-[#57534E] dark:text-[#A8A29E]">
            <span>Trip countdown &amp; season</span>
            <Calendar className="h-4 w-4 text-[#2F5D50] dark:text-[#52947E]" strokeWidth={1.5} />
          </div>
          <p className="mt-2 font-mono text-xl font-bold text-[#1C1917] dark:text-[#F5F2EB] tabular-nums">
            {daysUntilDeparture !== null && daysUntilDeparture > 0
              ? `${daysUntilDeparture} days`
              : primaryStay
                ? 'Active / scheduled'
                : 'No trip scheduled'}
          </p>
          <div className="mt-1.5 flex items-center gap-2 text-xs text-[#57534E] dark:text-[#A8A29E]">
            <SemanticLabel tone={seasonMeta.tone}>{seasonMeta.label}</SemanticLabel>
            <span className="truncate">{seasonEntry?.reason || 'Check seasonal calendar'}</span>
          </div>
        </div>

        <div className="we-card p-4">
          <div className="flex items-center justify-between text-xs text-[#57534E] dark:text-[#A8A29E]">
            <span>Saved places &amp; readiness</span>
            <Bookmark className="h-4 w-4 text-[#2F5D50] dark:text-[#52947E]" strokeWidth={1.5} />
          </div>
          <p className="mt-2 font-mono text-xl font-bold text-[#1C1917] dark:text-[#F5F2EB] tabular-nums">
            {savedPlaces.length} places
          </p>
          <p className="mt-1 font-mono text-xs text-[#57534E] dark:text-[#A8A29E] tabular-nums">
            {completedCount}/{checklist.length} readiness checks complete
          </p>
        </div>
      </section>

      {/* Core Setup Status Strip (Accommodation, Coworking, Gym, Visa) */}
      <section className="we-card p-5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-sm font-bold text-[#1C1917] dark:text-[#F5F2EB]">
            Living &amp; working setup for {primaryDest.city}
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('saved')}
            className="text-xs font-medium text-[#2F5D50] hover:underline dark:text-[#52947E]"
          >
            Manage saved places
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="border-t border-[#E2DDD5] pt-3 dark:border-[#332F2A]">
            <div className="flex items-center gap-1.5 text-xs text-[#57534E] dark:text-[#A8A29E]">
              <Home className="h-3.5 w-3.5 text-[#2F5D50] dark:text-[#52947E]" strokeWidth={1.5} /> Accommodation
            </div>
            <p className="mt-1 text-sm font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
              {accomPlace ? accomPlace.name : 'Not assigned'}
            </p>
            <p className="mt-0.5 text-xs text-[#57534E] dark:text-[#A8A29E]">
              {accomPlace
                ? `${accomPlace.status} · ${accomPlace.price ? formatMoney(accomPlace.price, accomPlace.priceCurrency) : 'Price unknown'}`
                : 'Shortlist apartments in Saved'}
            </p>
          </div>

          <div className="border-t border-[#E2DDD5] pt-3 dark:border-[#332F2A]">
            <div className="flex items-center gap-1.5 text-xs text-[#57534E] dark:text-[#A8A29E]">
              <Briefcase className="h-3.5 w-3.5 text-[#2F5D50] dark:text-[#52947E]" strokeWidth={1.5} /> Coworking
            </div>
            <p className="mt-1 text-sm font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
              {cwPlace ? cwPlace.name : 'Not assigned'}
            </p>
            <p className="mt-0.5 text-xs text-[#57534E] dark:text-[#A8A29E]">
              {cwPlace?.openingHours || 'Verify hours match UK shift'}
            </p>
          </div>

          <div className="border-t border-[#E2DDD5] pt-3 dark:border-[#332F2A]">
            <div className="flex items-center gap-1.5 text-xs text-[#57534E] dark:text-[#A8A29E]">
              <Dumbbell className="h-3.5 w-3.5 text-[#B45309] dark:text-[#F59E0B]" strokeWidth={1.5} /> Gym
            </div>
            <p className="mt-1 text-sm font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
              {gymPlace ? gymPlace.name : 'Not assigned'}
            </p>
            <p className="mt-0.5 text-xs text-[#57534E] dark:text-[#A8A29E]">
              {gymPlace?.openingHours || 'Shortlist gyms in Saved'}
            </p>
          </div>

          <div className="border-t border-[#E2DDD5] pt-3 dark:border-[#332F2A]">
            <div className="flex items-center gap-1.5 text-xs text-[#57534E] dark:text-[#A8A29E]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#2F5D50] dark:text-[#52947E]" strokeWidth={1.5} /> Visa &amp; Remote Work
            </div>
            <p className="mt-1 text-sm font-semibold text-[#1C1917] dark:text-[#F5F2EB] capitalize">
              {(primaryStay?.visaStatus || 'not_checked').replace(/_/g, ' ')}
            </p>
            <p className="mt-0.5 text-xs text-[#57534E] dark:text-[#A8A29E]">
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
        <div className="we-card lg:col-span-7 p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-bold text-[#1C1917] dark:text-[#F5F2EB]">
                Destination readiness checklist ({primaryDest.city})
              </h2>
              <p className="text-xs text-[#57534E] dark:text-[#A8A29E] mt-0.5">
                {completedCount} of {checklist.length} essential remote-work travel checks complete
              </p>
            </div>
            <div className="flex items-center gap-2">
              <SemanticLabel tone={readinessPct >= 80 ? 'green' : readinessPct >= 40 ? 'amber' : 'grey'}>
                {readinessPct >= 80 ? 'Ready' : readinessPct >= 40 ? 'In progress' : 'Early'}
              </SemanticLabel>
              <span className="font-mono text-sm font-semibold text-[#2F5D50] dark:text-[#52947E] tabular-nums">
                {readinessPct}%
              </span>
            </div>
          </div>

          <div className="we-progress-track mt-3.5">
            <div
              className="we-progress-fill bg-[#2F5D50] dark:bg-[#52947E]"
              style={{ width: `${readinessPct}%` }}
            />
          </div>

          <div className="mt-4 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {checklist.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => toggleChecklistItem(item.id)}
                className="flex items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-xs hover:bg-[#EFECE6] dark:hover:bg-[#2A2723] transition-colors duration-150 ease-out"
              >
                {item.completed ? (
                  <CheckSquare className="h-4 w-4 shrink-0 text-[#2F5D50] dark:text-[#52947E]" strokeWidth={1.5} />
                ) : (
                  <Square className="h-4 w-4 shrink-0 text-[#57534E]/60 dark:text-[#A8A29E]/60" strokeWidth={1.5} />
                )}
                <span
                  className={
                    item.completed
                      ? 'text-[#57534E]/70 line-through dark:text-[#A8A29E]/60'
                      : 'text-[#1C1917] dark:text-[#F5F2EB] font-medium'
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
          <div className="we-card p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-bold text-[#1C1917] dark:text-[#F5F2EB]">
                Advisory reminders ({tripAdvisories.length + expiring.length})
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('trips')}
                className="text-xs font-medium text-[#2F5D50] hover:underline dark:text-[#52947E]"
              >
                Review itinerary
              </button>
            </div>
            {expiring.map((d) => (
              <p key={d.document.id} className="mt-3 flex items-start gap-2 text-xs text-[#1C1917] dark:text-[#F5F2EB]">
                <AlertTriangle
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    d.level === 'warning' ? 'text-[#B45309] dark:text-[#F59E0B]' : 'text-[#B91C1C] dark:text-[#EF4444]'
                  }`}
                  strokeWidth={1.5}
                />
                <span>
                  <strong>{d.document.label}</strong>: {documentStatusLabel(d).toLowerCase()}
                  {d.tripName && `, before the end of ${d.tripName}`}
                </span>
              </p>
            ))}
            {tripAdvisories.length === 0 ? (
              <p className="mt-3 text-xs text-[#57534E] dark:text-[#A8A29E]">
                No trip warnings detected right now.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-[#E2DDD5] dark:divide-[#332F2A]">
                {tripAdvisories.slice(0, 4).map((w) => (
                  <li key={w.id} className="py-2.5 first:pt-0 last:pb-0">
                    <div className="flex items-start gap-2">
                      <AlertTriangle
                        className={`h-4 w-4 shrink-0 mt-0.5 ${
                          w.severity === 'high'
                            ? 'text-[#B91C1C] dark:text-[#EF4444]'
                            : 'text-[#B45309] dark:text-[#F59E0B]'
                        }`}
                        strokeWidth={1.5}
                      />
                      <div>
                        <p className="text-xs font-semibold text-[#1C1917] dark:text-[#F5F2EB]">{w.title}</p>
                        <p className="mt-0.5 text-xs text-[#57534E] dark:text-[#A8A29E] leading-relaxed">
                          {w.explanation}
                        </p>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="we-card p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-bold text-[#1C1917] dark:text-[#F5F2EB]">
                Upcoming stops
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('explore')}
                className="text-xs font-medium text-[#2F5D50] hover:underline dark:text-[#52947E]"
              >
                Discover more
              </button>
            </div>
            <div className="mt-3 divide-y divide-[#E2DDD5] dark:divide-[#332F2A]">
              {(activeTrip?.stays || []).map((stay) => (
                <button
                  key={stay.id}
                  type="button"
                  onClick={() => onOpenDestination(stay.destinationId)}
                  className="flex w-full items-center justify-between py-2.5 text-left group transition-colors duration-150 ease-out"
                >
                  <div>
                    <p className="text-sm font-semibold text-[#1C1917] group-hover:text-[#2F5D50] dark:text-[#F5F2EB] dark:group-hover:text-[#52947E]">
                      {stay.city}, {stay.country}
                    </p>
                    <p className="font-mono text-xs text-[#57534E] dark:text-[#A8A29E] tabular-nums">
                      {stay.arrivalDate} → {stay.departureDate} ({calculateNights(stay.arrivalDate, stay.departureDate)} nights)
                    </p>
                  </div>
                  <ArrowRight className="h-4 w-4 text-[#57534E] group-hover:text-[#2F5D50] dark:text-[#A8A29E] dark:group-hover:text-[#52947E]" strokeWidth={1.5} />
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
