import type {
  CurrencyCode,
  Destination,
  DestinationCostEstimate,
  ExchangeRatesConfig,
  UserPreferences,
} from '../types/nomad';
import { convertCurrency } from './budgetEngine';
import { convertWorkingHours } from './timezoneEngine';

export interface DestinationMatchResult {
  score: number | null; // null when insufficient data
  statusLabel: 'Strong match' | 'Good match' | 'Review required' | 'Capped — check warnings' | 'Insufficient data';
  cappedByRisk: boolean;
  warnings: string[];
  unknownFields: string[];
  estimatedMonthlyGBP?: number;
  estimatedMonthlyPreferred?: number;
  localWorkHoursLabel: string;
  workHoursCompatible: boolean;
}

function comfortableMonthlyCost(c: DestinationCostEstimate): number {
  return (
    c.accommodationComfortable +
    c.foodMonthly +
    c.groceriesMonthly +
    c.coworkingMonthly +
    c.gymMonthly +
    c.localTransportMonthly +
    c.mobileDataMonthly +
    c.utilitiesMonthly +
    c.laundryMonthly +
    c.entertainmentMonthly
  );
}

/** Comfortable monthly cost in the given currency, or undefined when it has not been researched. */
export function estimateMonthlyCost(
  { costEstimate }: Pick<Destination, 'costEstimate'>,
  currency: CurrencyCode,
  rates: ExchangeRatesConfig
): number | undefined {
  if (!costEstimate) return undefined;
  return Math.round(convertCurrency(comfortableMonthlyCost(costEstimate), costEstimate.currency, currency, rates));
}

/**
 * Calculates a transparent personal match score for a destination.
 * Enforces two non-negotiable rules:
 * 1. Unknown information is never given a positive rating; tracked explicitly.
 * 2. A high lifestyle or affordability score NEVER overrides unresolved immigration
 *    eligibility or serious safety warnings.
 */
export function evaluateDestinationMatch(
  destination: Destination,
  prefs: UserPreferences,
  rates: ExchangeRatesConfig,
  travelMonth: number = new Date().getMonth() + 1
): DestinationMatchResult {
  const warnings: string[] = [];
  const unknownFields: string[] = [];

  // Working hours conversion for the selected month (15th of month)
  const dateISO = `2026-${String(travelMonth).padStart(2, '0')}-15`;
  const workConv = convertWorkingHours({
    employerTimeZone: prefs.employerTimeZone,
    destinationTimeZone: destination.timeZone,
    workStart: prefs.workStartTime,
    workEnd: prefs.workEndTime,
    dateISO,
    maxLocalFinishTime: prefs.maxLocalFinishTime,
  });

  // Check immigration & safety gates first
  let hasUnresolvedImmigration = false;
  if (
    destination.immigration.remoteWorkingPermission === 'restricted' ||
    destination.immigration.remoteWorkingPermission === 'not_researched' ||
    destination.immigration.remoteWorkingPermission === 'unclear'
  ) {
    hasUnresolvedImmigration = true;
    warnings.push(
      destination.immigration.remoteWorkingPermission === 'restricted'
        ? 'Remote-working permission is restricted.'
        : destination.immigration.remoteWorkingPermission === 'not_researched'
          ? 'Immigration & remote-working legality not yet researched.'
          : 'Remote-working permission is unclear — verify official rules.'
    );
  }

  let hasSeriousSafetyWarning = false;
  if (destination.touristSafety === 'high_risk') {
    hasSeriousSafetyWarning = true;
    warnings.push('Serious safety warning applies to this destination.');
  } else if (destination.touristSafety === 'caution') {
    warnings.push('Elevated tourist safety caution — check neighbourhood advice.');
  } else if (destination.touristSafety === 'unknown') {
    unknownFields.push('Safety assessment');
  }

  // Track unknowns explicitly
  if (destination.internetReliability === 'unknown') unknownFields.push('Internet reliability');
  if (destination.coworkingAvailability === 'unknown') unknownFields.push('Coworking availability');
  if (!destination.costEstimate) unknownFields.push('Cost of living');

  const monthClimate = destination.monthlyClimate.find((m) => m.month === travelMonth);
  if (!monthClimate || monthClimate.status === 'unknown') {
    unknownFields.push('Seasonal weather');
  } else if (monthClimate.status === 'less_favourable') {
    warnings.push(`Month ${travelMonth} weather: ${monthClimate.reason}`);
  }

  const estimatedMonthlyGBP = destination.costEstimate && comfortableMonthlyCost(destination.costEstimate);
  const estimatedMonthlyPreferred = estimateMonthlyCost(destination, prefs.preferredCurrency, rates);

  // If almost all research data is unknown, do NOT fabricate a score
  if (unknownFields.length >= 3 && destination.dataStatus === 'awaiting_research') {
    return {
      score: null,
      statusLabel: 'Insufficient data',
      cappedByRisk: false,
      warnings,
      unknownFields,
      estimatedMonthlyGBP,
      estimatedMonthlyPreferred,
      localWorkHoursLabel: `${workConv.localStart}–${workConv.localEnd}${workConv.crossesMidnight ? ' (+1d)' : ''}`,
      workHoursCompatible: workConv.compatibleWithMaxFinish,
    };
  }

  // Weighted scoring (0..100) only for known criteria
  let earned = 0;
  let maxPossible = 0;

  // 1. Working hours (25 pts)
  maxPossible += 25;
  if (workConv.compatibleWithMaxFinish) {
    earned += 25;
  } else if (!workConv.crossesMidnight) {
    earned += 12;
  } else {
    earned += 4;
    warnings.push(workConv.compatibilityNote);
  }

  // 2. Budget fit (20 pts)
  if (estimatedMonthlyPreferred !== undefined) {
    maxPossible += 20;
    if (estimatedMonthlyPreferred <= prefs.monthlyBudget) {
      earned += 20;
    } else if (estimatedMonthlyPreferred <= prefs.monthlyBudget * 1.2) {
      earned += 11;
    } else {
      earned += 3;
    }
  }

  // 3. Internet & Coworking (20 pts)
  if (destination.internetReliability !== 'unknown') {
    maxPossible += 12;
    const netScores: Record<string, number> = {
      excellent: 12,
      good: 10,
      moderate: 6,
      limited: 3,
      poor: 1,
    };
    earned += netScores[destination.internetReliability] ?? 0;
  }
  if (destination.coworkingAvailability !== 'unknown') {
    maxPossible += 8;
    const cwScores: Record<string, number> = {
      excellent: 8,
      good: 7,
      moderate: 4,
      limited: 2,
      poor: 0,
    };
    earned += cwScores[destination.coworkingAvailability] ?? 0;
  }

  // 4. Weather in travel month (15 pts)
  if (monthClimate && monthClimate.status !== 'unknown') {
    maxPossible += 15;
    if (monthClimate.status === 'recommended') earned += 15;
    else if (monthClimate.status === 'good') earned += 10;
    else earned += 2;
  }

  // 5. Lifestyle overlap (10 pts)
  if (prefs.interests.length > 0 && destination.lifestyleTags.length > 0) {
    maxPossible += 10;
    const matches = prefs.interests.filter((i) => destination.lifestyleTags.includes(i)).length;
    earned += Math.round((matches / prefs.interests.length) * 10);
  }

  // 6. Safety (10 pts)
  if (destination.touristSafety !== 'unknown') {
    maxPossible += 10;
    if (destination.touristSafety === 'high') earned += 10;
    else if (destination.touristSafety === 'moderate') earned += 7;
    else if (destination.touristSafety === 'caution') earned += 3;
    else earned += 0;
  }

  let rawScore = maxPossible > 0 ? Math.round((earned / maxPossible) * 100) : 0;

  // Hard cap enforcement: lifestyle/affordability NEVER overrides safety or unresolved immigration
  let cappedByRisk = false;
  if (hasSeriousSafetyWarning && rawScore > 35) {
    rawScore = 35;
    cappedByRisk = true;
  } else if (hasUnresolvedImmigration && rawScore > 59) {
    rawScore = 59;
    cappedByRisk = true;
  }

  let statusLabel: DestinationMatchResult['statusLabel'] = 'Good match';
  if (cappedByRisk) {
    statusLabel = 'Capped — check warnings';
  } else if (rawScore >= 78) {
    statusLabel = 'Strong match';
  } else if (rawScore >= 60) {
    statusLabel = 'Good match';
  } else {
    statusLabel = 'Review required';
  }

  return {
    score: rawScore,
    statusLabel,
    cappedByRisk,
    warnings,
    unknownFields,
    estimatedMonthlyGBP,
    estimatedMonthlyPreferred,
    localWorkHoursLabel: `${workConv.localStart}–${workConv.localEnd}${workConv.crossesMidnight ? ' (+1d)' : ''}`,
    workHoursCompatible: workConv.compatibleWithMaxFinish,
  };
}
