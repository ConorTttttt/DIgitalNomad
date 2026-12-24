import type {
  Destination,
  ExchangeRatesConfig,
  LifestylePlan,
  SavedPlace,
  Trip,
  UserPreferences,
  VisaStayLog,
} from '../types/nomad';
import { calculateLifestylePlanMonthlyTotal, formatMoney } from './budgetEngine';
import { checkVisaLength, visaIssueDetail, visaIssueTitle } from './visaLength';
import { checkCoworkingCompatibility, convertWorkingHours } from './timezoneEngine';

export interface TripAdvisoryWarning {
  id: string;
  stayId?: string;
  severity: 'high' | 'medium' | 'info';
  category:
    | 'overlap'
    | 'weather'
    | 'accommodation'
    | 'visa'
    | 'budget'
    | 'working_hours'
    | 'coworking'
    | 'transport';
  title: string;
  explanation: string;
}

export function calculateNights(arrivalDate: string, departureDate: string): number {
  const a = new Date(arrivalDate + 'T00:00:00Z').getTime();
  const b = new Date(departureDate + 'T00:00:00Z').getTime();
  if (Number.isNaN(a) || Number.isNaN(b) || b <= a) return 0;
  return Math.round((b - a) / 86400000);
}

/**
 * Evaluates a trip against climate, schedule overlaps, accommodation, visa status,
 * budget, working hours, coworking opening hours, and transport arrangements.
 */
export function validateTripAdvisories(params: {
  trip: Trip;
  destinations: Destination[];
  savedPlaces: SavedPlace[];
  lifestylePlans: LifestylePlan[];
  prefs: UserPreferences;
  rates: ExchangeRatesConfig;
  visaLogs?: VisaStayLog[];
}): TripAdvisoryWarning[] {
  const { trip, destinations, savedPlaces, lifestylePlans, prefs, rates, visaLogs = [] } = params;
  const warnings: TripAdvisoryWarning[] = [];

  // Sort copy by arrival date to detect overlaps
  const sorted = [...trip.stays].sort((a, b) => a.arrivalDate.localeCompare(b.arrivalDate));
  for (let i = 0; i < sorted.length - 1; i++) {
    const curr = sorted[i];
    const next = sorted[i + 1];
    if (curr.departureDate > next.arrivalDate) {
      warnings.push({
        id: `overlap-${curr.id}-${next.id}`,
        stayId: curr.id,
        severity: 'high',
        category: 'overlap',
        title: `Overlapping dates: ${curr.city} & ${next.city}`,
        explanation: `${curr.city} departs on ${curr.departureDate}, which overlaps with arriving in ${next.city} on ${next.arrivalDate}.`,
      });
    }
  }

  for (const stay of trip.stays) {
    const dest = destinations.find((d) => d.id === stay.destinationId);
    const plan = lifestylePlans.find((p) => p.id === stay.lifestylePlanId);
    const arrivalMonth = Number(stay.arrivalDate.split('-')[1]) || 1;

    // 1. Weather check
    if (dest) {
      const climate = dest.monthlyClimate.find((m) => m.month === arrivalMonth);
      if (climate && climate.status === 'less_favourable') {
        warnings.push({
          id: `weather-${stay.id}`,
          stayId: stay.id,
          severity: 'high',
          category: 'weather',
          title: `Unfavourable seasonal weather in ${stay.city}`,
          explanation: `${climate.reason}${climate.hazards.length ? ` (${climate.hazards.join(', ')})` : ''}.`,
        });
      }
    }

    // 2. Missing accommodation
    const hasPlanAccom = plan?.items.some((i) => i.category === 'accommodation' && i.savedPlaceId);
    if (!stay.accommodationPlaceId && !hasPlanAccom) {
      warnings.push({
        id: `accom-${stay.id}`,
        stayId: stay.id,
        severity: 'medium',
        category: 'accommodation',
        title: `No accommodation assigned for ${stay.city}`,
        explanation: `Link a shortlisted or booked accommodation, or attach a lifestyle plan that includes accommodation.`,
      });
    }

    // 3. Unresolved visa
    if (stay.visaStatus === 'not_checked' || stay.visaStatus === 'issue_flagged') {
      warnings.push({
        id: `visa-${stay.id}`,
        stayId: stay.id,
        severity: 'high',
        category: 'visa',
        title: `Unresolved visa & remote-work status in ${stay.country}`,
        explanation: dest
          ? `Entry status is "${stay.visaStatus.replace(/_/g, ' ')}". Remote-working permission is listed as "${dest.immigration.remoteWorkingPermission.replace(/_/g, ' ')}". Verify official government rules before booking.`
          : `Visa status has not been confirmed yet.`,
      });
    }

    // 4. Budget overrun
    const monthlyBudgetCost = plan
      ? calculateLifestylePlanMonthlyTotal(plan, prefs.preferredCurrency, rates).total
      : stay.estimatedMonthlyBudgetGBP;

    if (monthlyBudgetCost !== undefined && monthlyBudgetCost > prefs.monthlyBudget) {
      warnings.push({
        id: `budget-${stay.id}`,
        stayId: stay.id,
        severity: 'medium',
        category: 'budget',
        title: `Budget overrun in ${stay.city}`,
        explanation: `Estimated monthly spend (${formatMoney(monthlyBudgetCost, prefs.preferredCurrency)}) exceeds your ${formatMoney(prefs.monthlyBudget, prefs.preferredCurrency)} monthly target.`,
      });
    }

    // 5. Working hours & Coworking compatibility
    if (dest) {
      const workConv = convertWorkingHours({
        employerTimeZone: prefs.employerTimeZone,
        destinationTimeZone: dest.timeZone,
        workStart: prefs.workStartTime,
        workEnd: prefs.workEndTime,
        dateISO: stay.arrivalDate,
        maxLocalFinishTime: prefs.maxLocalFinishTime,
      });

      if (!workConv.compatibleWithMaxFinish) {
        warnings.push({
          id: `workhours-${stay.id}`,
          stayId: stay.id,
          severity: 'medium',
          category: 'working_hours',
          title: `Challenging working hours in ${stay.city}`,
          explanation: workConv.compatibilityNote,
        });
      }

      const coworkingPlaceId =
        stay.coworkingPlaceId ||
        plan?.items.find((i) => i.category === 'coworking' && i.savedPlaceId)?.savedPlaceId;
      const cwPlace = savedPlaces.find((p) => p.id === coworkingPlaceId);
      if (cwPlace?.coworkingDetails) {
        const compat = checkCoworkingCompatibility(
          workConv,
          cwPlace.coworkingDetails.openHour,
          cwPlace.coworkingDetails.closeHour,
          cwPlace.coworkingDetails.access24Hour
        );
        if (compat.status === 'partial' || compat.status === 'incompatible') {
          warnings.push({
            id: `coworking-${stay.id}`,
            stayId: stay.id,
            severity: 'medium',
            category: 'coworking',
            title: `Coworking hours mismatch at ${cwPlace.name}`,
            explanation: compat.note,
          });
        }
      }
    }

    // 6. Missing transport
    if (!stay.transportBooked) {
      warnings.push({
        id: `transport-${stay.id}`,
        stayId: stay.id,
        severity: 'info',
        category: 'transport',
        title: `Transport not yet booked for ${stay.city}`,
        explanation: `Flights or overland transport for arrival on ${stay.arrivalDate} are still unmarked.`,
      });
    }
  }

  // 7. Planned days beyond the recorded visa-free stay
  for (const issue of checkVisaLength(trip.stays, destinations, visaLogs)) {
    warnings.push({
      id: `visa-length-${issue.stayId}`,
      stayId: issue.stayId,
      severity: 'high',
      category: 'visa',
      title: visaIssueTitle(issue),
      explanation: visaIssueDetail(issue),
    });
  }

  return warnings;
}

export interface VisaRuleProgress {
  country: string;
  countingRule: VisaStayLog['countingRule'];
  daysUsed: number;
  maxAllowedDays: number;
  daysRemaining: number;
  exceedsAllowance: boolean;
  ruleDescription: string;
}

/**
 * Evaluates configured visa logs using per-country counting methods rather than
 * assuming a universal 90-day allowance.
 */
export function evaluateVisaDayTracker(
  logs: VisaStayLog[],
  referenceDateISO: string
): VisaRuleProgress[] {
  const byCountry = new Map<string, VisaStayLog[]>();
  for (const log of logs) {
    const list = byCountry.get(log.country) || [];
    list.push(log);
    byCountry.set(log.country, list);
  }

  const refDate = new Date(referenceDateISO + 'T00:00:00Z');
  const results: VisaRuleProgress[] = [];

  for (const [country, countryLogs] of byCountry.entries()) {
    const primary = countryLogs[countryLogs.length - 1];
    let daysUsed = 0;
    let ruleDescription = '';

    if (primary.countingRule === 'per_entry') {
      daysUsed = calculateNights(primary.entryDate, primary.exitDate) + 1;
      ruleDescription = `Per-entry limit (${primary.maxAllowedDays} days per stay)`;
    } else if (primary.countingRule === 'rolling_180') {
      const windowStart = new Date(refDate.getTime() - 179 * 86400000);
      for (const l of countryLogs) {
        const s = new Date(l.entryDate + 'T00:00:00Z');
        const e = new Date(l.exitDate + 'T00:00:00Z');
        const clampedStart = s > windowStart ? s : windowStart;
        const clampedEnd = e < refDate ? e : refDate;
        if (clampedEnd >= clampedStart) {
          daysUsed += Math.round((clampedEnd.getTime() - clampedStart.getTime()) / 86400000) + 1;
        }
      }
      ruleDescription = `Rolling 180-day window (${primary.maxAllowedDays} days max)`;
    } else {
      const refYear = refDate.getUTCFullYear();
      for (const l of countryLogs) {
        const s = new Date(l.entryDate + 'T00:00:00Z');
        const e = new Date(l.exitDate + 'T00:00:00Z');
        const yStart = new Date(Date.UTC(refYear, 0, 1));
        const yEnd = new Date(Date.UTC(refYear, 11, 31));
        const clampedStart = s > yStart ? s : yStart;
        const clampedEnd = e < yEnd ? e : yEnd;
        if (clampedEnd >= clampedStart) {
          daysUsed += Math.round((clampedEnd.getTime() - clampedStart.getTime()) / 86400000) + 1;
        }
      }
      ruleDescription = `Calendar year allowance (${primary.maxAllowedDays} days in ${refYear})`;
    }

    const daysRemaining = primary.maxAllowedDays - daysUsed;
    results.push({
      country,
      countingRule: primary.countingRule,
      daysUsed,
      maxAllowedDays: primary.maxAllowedDays,
      daysRemaining,
      exceedsAllowance: daysRemaining < 0,
      ruleDescription,
    });
  }

  return results;
}
