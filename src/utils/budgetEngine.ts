import type {
  CurrencyCode,
  DestinationCostEstimate,
  ExchangeRatesConfig,
  LifestylePlan,
  PricingFrequency,
  SavedPlace,
} from '../types/nomad';

export const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  GBP: '£',
  USD: '$',
  EUR: '€',
  THB: '฿',
  VND: '₫',
  MYR: 'RM',
  IDR: 'Rp',
  JPY: '¥',
  KRW: '₩',
  TWD: 'NT$',
  LKR: 'Rs',
  NPR: 'NPR ',
  COP: 'COP ',
  PEN: 'S/',
  ARS: 'ARS ',
  BRL: 'R$',
  CLP: 'CLP ',
  UYU: '$U',
  SGD: 'S$',
  PHP: '₱',
  KHR: '៛',
  LAK: '₭',
};

export const DEFAULT_DEMO_EXCHANGE_RATES: ExchangeRatesConfig = {
  mode: 'demonstration',
  lastUpdated: '2026-03-01',
  exchangeRateSource: 'demo',
  exchangeRatesUpdatedAt: null,
  ratesFromGBP: {
    GBP: 1,
    USD: 1.27,
    EUR: 1.18,
    THB: 44.5,
    VND: 32200,
    MYR: 5.65,
    IDR: 20400,
    JPY: 192,
    KRW: 1740,
    TWD: 41.2,
    LKR: 380,
    NPR: 170,
    COP: 5250,
    PEN: 4.78,
    ARS: 1320,
    BRL: 7.35,
    CLP: 1210,
    UYU: 53.5,
    SGD: 1.71,
    PHP: 73.5,
    KHR: 5150,
    LAK: 27800,
  },
};

export function convertCurrency(
  amount: number,
  from: CurrencyCode,
  to: CurrencyCode,
  rates: ExchangeRatesConfig
): number {
  if (from === to) return amount;
  const fromRate = rates.ratesFromGBP[from] || 1;
  const toRate = rates.ratesFromGBP[to] || 1;
  const inGBP = amount / fromRate;
  return inGBP * toRate;
}

export function formatMoney(amount: number, currency: CurrencyCode, maximumFractionDigits = 0): string {
  const symbol = CURRENCY_SYMBOLS[currency] || `${currency} `;
  const formatted = amount.toLocaleString('en-GB', {
    minimumFractionDigits: 0,
    maximumFractionDigits,
  });
  return `${symbol}${formatted}`;
}

/** Units of `to` per one `from`, or null when either rate is missing, rather than assuming 1:1. */
export function getExchangeRate(
  from: CurrencyCode,
  to: CurrencyCode,
  rates: ExchangeRatesConfig
): number | null {
  if (from === to) return 1;
  const fromRate = rates.ratesFromGBP[from];
  const toRate = rates.ratesFromGBP[to];
  return fromRate > 0 && toRate > 0 ? toRate / fromRate : null;
}

/** Keeps small amounts readable (0.022) and drops meaningless decimals from large ones. */
export function formatExchangeAmount(amount: number, currency: CurrencyCode): string {
  const digits = amount >= 1000 || amount === 0 ? 0 : amount >= 1 ? 2 : Math.min(8, 1 - Math.floor(Math.log10(amount)));
  return formatMoney(amount, currency, digits);
}

export function normalizePriceToMonthly(
  amount: number | undefined,
  frequency: PricingFrequency,
  stayDays = 30
): number | undefined {
  if (amount === undefined || Number.isNaN(amount)) return undefined;
  switch (frequency) {
    case 'month':
      return amount;
    case 'week':
      return (amount / 7) * 30;
    case 'night':
    case 'day':
      return amount * stayDays;
    case 'one_off':
      return amount;
    default:
      return undefined;
  }
}

export type BudgetTier = 'budget' | 'comfortable' | 'higher_comfort';

export interface CustomBudgetAssumptions {
  accommodation: number;
  food: number;
  groceries: number;
  coworking: number;
  gym: number;
  localTransport: number;
  mobileData: number;
  utilities: number;
  laundry: number;
  entertainment: number;
  travelInsurance: number;
  visaFees: number;
  flights: number;
  emergencyContingencyPct: number; // e.g. 10
}

export interface CalculatedBudgetSummary {
  currency: CurrencyCode;
  stayDays: number;
  monthlySubtotal: number;
  monthlyContingency: number;
  monthlyTotal: number;
  weeklyTotal: number;
  dailyTotal: number;
  tripTotal: number; // includes one-off flights + visaFees
  avoidedDoubleCountingItems: string[];
  breakdown: {
    label: string;
    monthlyAmount: number;
    includedInAccommodation?: boolean;
    sourceNote?: string;
  }[];
}

export function buildAssumptionsFromEstimate(
  estimate: DestinationCostEstimate,
  tier: BudgetTier,
  targetCurrency: CurrencyCode,
  rates: ExchangeRatesConfig
): CustomBudgetAssumptions {
  const tierFactor = tier === 'budget' ? 0.8 : tier === 'higher_comfort' ? 1.35 : 1;
  const baseAccom =
    tier === 'budget'
      ? estimate.accommodationBudget
      : tier === 'higher_comfort'
        ? estimate.accommodationHigher
        : estimate.accommodationComfortable;

  const conv = (val: number) => Math.round(convertCurrency(val, estimate.currency, targetCurrency, rates));

  return {
    accommodation: conv(baseAccom),
    food: conv(estimate.foodMonthly * tierFactor),
    groceries: conv(estimate.groceriesMonthly * tierFactor),
    coworking: conv(estimate.coworkingMonthly),
    gym: conv(estimate.gymMonthly),
    localTransport: conv(estimate.localTransportMonthly * tierFactor),
    mobileData: conv(estimate.mobileDataMonthly),
    utilities: conv(estimate.utilitiesMonthly),
    laundry: conv(estimate.laundryMonthly),
    entertainment: conv(estimate.entertainmentMonthly * tierFactor),
    travelInsurance: conv(estimate.insuranceMonthly),
    visaFees: conv(30),
    flights: conv(320),
    emergencyContingencyPct: 10,
  };
}

/**
 * Calculates daily, weekly, monthly, and total trip budgets while preventing
 * double-counting when selected accommodation already includes coworking or gym.
 */
export function calculateDestinationBudget(params: {
  assumptions: CustomBudgetAssumptions;
  stayDays: number;
  currency: CurrencyCode;
  rates: ExchangeRatesConfig;
  selectedAccommodation?: SavedPlace;
  selectedCoworking?: SavedPlace;
  selectedGym?: SavedPlace;
}): CalculatedBudgetSummary {
  const {
    assumptions,
    stayDays,
    currency,
    rates,
    selectedAccommodation,
    selectedCoworking,
    selectedGym,
  } = params;

  const avoidedDoubleCountingItems: string[] = [];

  // Accommodation override from real saved place if selected
  let accomMonthly = assumptions.accommodation;
  let accomNote = 'Tier assumption';
  if (selectedAccommodation) {
    const rawMonthly =
      selectedAccommodation.accommodationDetails?.monthlyPrice ??
      normalizePriceToMonthly(
        selectedAccommodation.price,
        selectedAccommodation.pricingFrequency,
        30
      );
    if (rawMonthly !== undefined) {
      accomMonthly = Math.round(
        convertCurrency(rawMonthly, selectedAccommodation.priceCurrency, currency, rates)
      );
      accomNote = `${selectedAccommodation.name} (${formatMoney(rawMonthly, selectedAccommodation.priceCurrency)}/mo)`;
    }
  }

  const coworkingIncludedInAccom =
    selectedAccommodation?.accommodationDetails?.coworkingIncluded === true;
  const gymIncludedInAccom = selectedAccommodation?.accommodationDetails?.gymIncluded === true;

  let coworkingMonthly = assumptions.coworking;
  let coworkingNote = 'Tier assumption';
  if (coworkingIncludedInAccom) {
    coworkingMonthly = 0;
    coworkingNote = `Included in ${selectedAccommodation?.name}`;
    avoidedDoubleCountingItems.push('Coworking (included in accommodation)');
  } else if (selectedCoworking) {
    const raw =
      selectedCoworking.coworkingDetails?.monthlyMembershipPrice ??
      normalizePriceToMonthly(selectedCoworking.price, selectedCoworking.pricingFrequency, 30);
    if (raw !== undefined) {
      coworkingMonthly = Math.round(
        convertCurrency(raw, selectedCoworking.priceCurrency, currency, rates)
      );
      coworkingNote = `${selectedCoworking.name} (${formatMoney(raw, selectedCoworking.priceCurrency)})`;
    }
  }

  let gymMonthly = assumptions.gym;
  let gymNote = 'Tier assumption';
  if (gymIncludedInAccom) {
    gymMonthly = 0;
    gymNote = `Included in ${selectedAccommodation?.name}`;
    avoidedDoubleCountingItems.push('Gym (included in accommodation)');
  } else if (selectedGym) {
    const raw =
      selectedGym.gymDetails?.monthlyPrice ??
      normalizePriceToMonthly(selectedGym.price, selectedGym.pricingFrequency, 30);
    if (raw !== undefined) {
      gymMonthly = Math.round(convertCurrency(raw, selectedGym.priceCurrency, currency, rates));
      gymNote = `${selectedGym.name} (${formatMoney(raw, selectedGym.priceCurrency)})`;
    }
  }

  const breakdown = [
    { label: 'Accommodation', monthlyAmount: accomMonthly, sourceNote: accomNote },
    {
      label: 'Coworking',
      monthlyAmount: coworkingMonthly,
      includedInAccommodation: coworkingIncludedInAccom,
      sourceNote: coworkingNote,
    },
    {
      label: 'Gym & fitness',
      monthlyAmount: gymMonthly,
      includedInAccommodation: gymIncludedInAccom,
      sourceNote: gymNote,
    },
    { label: 'Food & dining', monthlyAmount: assumptions.food },
    { label: 'Groceries', monthlyAmount: assumptions.groceries },
    { label: 'Local transport', monthlyAmount: assumptions.localTransport },
    { label: 'Mobile data / eSIM', monthlyAmount: assumptions.mobileData },
    { label: 'Utilities', monthlyAmount: assumptions.utilities },
    { label: 'Laundry', monthlyAmount: assumptions.laundry },
    { label: 'Entertainment & social', monthlyAmount: assumptions.entertainment },
    { label: 'Travel insurance', monthlyAmount: assumptions.travelInsurance },
  ];

  const monthlySubtotal = breakdown.reduce((sum, item) => sum + item.monthlyAmount, 0);
  const monthlyContingency = Math.round(
    monthlySubtotal * ((assumptions.emergencyContingencyPct || 0) / 100)
  );
  const monthlyTotal = monthlySubtotal + monthlyContingency;
  const dailyTotal = monthlyTotal / 30;
  const weeklyTotal = dailyTotal * 7;
  const recurringForStay = dailyTotal * Math.max(1, stayDays);
  const tripTotal = Math.round(recurringForStay + assumptions.flights + assumptions.visaFees);

  return {
    currency,
    stayDays,
    monthlySubtotal,
    monthlyContingency,
    monthlyTotal,
    weeklyTotal: Math.round(weeklyTotal),
    dailyTotal: Math.round(dailyTotal),
    tripTotal,
    avoidedDoubleCountingItems,
    breakdown,
  };
}

/**
 * Computes total monthly cost of a LifestylePlan in the user's preferred currency,
 * automatically ignoring any item marked `includedInAccommodation`.
 */
export function calculateLifestylePlanMonthlyTotal(
  plan: LifestylePlan,
  targetCurrency: CurrencyCode,
  rates: ExchangeRatesConfig
): {
  total: number;
  currency: CurrencyCode;
  includedSavingsNotes: string[];
} {
  let total = 0;
  const includedSavingsNotes: string[] = [];

  for (const item of plan.items) {
    if (item.includedInAccommodation) {
      includedSavingsNotes.push(`${item.label} included in accommodation`);
      continue;
    }
    total += convertCurrency(item.monthlyAmount, item.currency, targetCurrency, rates);
  }

  return {
    total: Math.round(total),
    currency: targetCurrency,
    includedSavingsNotes,
  };
}
