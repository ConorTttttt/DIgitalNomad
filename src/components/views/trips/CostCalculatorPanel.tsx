import React, { useEffect, useMemo, useState } from 'react';
import { Calculator, CheckCircle2, Info } from 'lucide-react';
import { useNomad } from '../../../context/NomadContext';
import type { CurrencyCode } from '../../../types/nomad';
import {
  buildAssumptionsFromEstimate,
  calculateDestinationBudget,
  convertCurrency,
  formatMoney,
  type BudgetTier,
  type CustomBudgetAssumptions,
} from '../../../utils/budgetEngine';
import { getExchangeRateSource } from '../../../services/exchangeRatesService';
import { SemanticLabel } from '../../shared/StatusText';

const CURRENCIES: CurrencyCode[] = ['GBP', 'USD', 'EUR', 'THB', 'VND', 'JPY', 'IDR', 'COP', 'ARS'];

export const CostCalculatorPanel: React.FC = () => {
  const { state, allDestinations } = useNomad();
  const { preferences, savedPlaces, exchangeRates } = state;

  const [destId, setDestId] = useState<string>('chiang-mai');
  const [tier, setTier] = useState<BudgetTier>('comfortable');
  const [stayDays, setStayDays] = useState<number>(preferences.typicalStayDays || 30);
  const [currency, setCurrency] = useState<CurrencyCode>(preferences.preferredCurrency);

  const [selectedAccomId, setSelectedAccomId] = useState<string>('');
  const [selectedCoworkingId, setSelectedCoworkingId] = useState<string>('');
  const [selectedGymId, setSelectedGymId] = useState<string>('');

  const dest = useMemo(
    () => allDestinations.find((d) => d.id === destId) || allDestinations[0],
    [allDestinations, destId]
  );

  const [assumptions, setAssumptions] = useState<CustomBudgetAssumptions>(() =>
    dest.costEstimate
      ? buildAssumptionsFromEstimate(dest.costEstimate, tier, currency, exchangeRates)
      : {
          accommodation: 600,
          food: 240,
          groceries: 100,
          coworking: 100,
          gym: 45,
          localTransport: 60,
          mobileData: 20,
          utilities: 50,
          laundry: 20,
          entertainment: 120,
          travelInsurance: 65,
          visaFees: 30,
          flights: 350,
          emergencyContingencyPct: 10,
        }
  );

  useEffect(() => {
    if (dest.costEstimate) {
      setAssumptions(buildAssumptionsFromEstimate(dest.costEstimate, tier, currency, exchangeRates));
    }
    setSelectedAccomId('');
    setSelectedCoworkingId('');
    setSelectedGymId('');
  }, [destId, tier, currency]);

  const cityPlaces = useMemo(
    () =>
      savedPlaces.filter(
        (p) => p.destinationId === dest.id || p.city.toLowerCase() === dest.city.toLowerCase()
      ),
    [savedPlaces, dest]
  );

  const accomPlaces = cityPlaces.filter((p) =>
    ['apartment', 'coliving', 'hotel', 'hostel'].includes(p.category)
  );
  const coworkingPlaces = cityPlaces.filter((p) => p.category === 'coworking');
  const gymPlaces = cityPlaces.filter((p) =>
    ['gym', 'swimming_pool', 'yoga_studio'].includes(p.category)
  );

  const summary = useMemo(
    () =>
      calculateDestinationBudget({
        assumptions,
        stayDays,
        currency,
        rates: exchangeRates,
        selectedAccommodation: accomPlaces.find((p) => p.id === selectedAccomId),
        selectedCoworking: coworkingPlaces.find((p) => p.id === selectedCoworkingId),
        selectedGym: gymPlaces.find((p) => p.id === selectedGymId),
      }),
    [
      assumptions,
      stayDays,
      currency,
      exchangeRates,
      accomPlaces,
      coworkingPlaces,
      gymPlaces,
      selectedAccomId,
      selectedCoworkingId,
      selectedGymId,
    ]
  );

  const targetBudgetInDisplayCurrency = useMemo(
    () =>
      Math.round(
        convertCurrency(
          preferences.monthlyBudget,
          preferences.preferredCurrency,
          currency,
          exchangeRates
        )
      ),
    [preferences.monthlyBudget, preferences.preferredCurrency, currency, exchangeRates]
  );

  const budgetUsagePct =
    targetBudgetInDisplayCurrency > 0
      ? Math.round((summary.monthlyTotal / targetBudgetInDisplayCurrency) * 100)
      : 0;
  const isOverBudget =
    targetBudgetInDisplayCurrency > 0 && summary.monthlyTotal > targetBudgetInDisplayCurrency;
  const isNearBudget = !isOverBudget && budgetUsagePct >= 85;

  const updateField = (field: keyof CustomBudgetAssumptions, val: string) => {
    setAssumptions((prev) => ({ ...prev, [field]: Math.max(0, Number(val) || 0) }));
  };

  return (
    <div className="space-y-6">
      {/* Top Selectors */}
      <div className="we-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F2EB] flex items-center gap-2">
            <Calculator className="h-4 w-4 text-[#2F5D50] dark:text-[#52947E]" strokeWidth={1.5} />
            Cost-of-Living &amp; Trip Budget Calculator
          </h3>
          {(() => {
            const fxSource = getExchangeRateSource(exchangeRates);
            return (
              <SemanticLabel
                tone={fxSource === 'live' ? 'teal' : fxSource === 'manual' ? 'grey' : 'amber'}
              >
                {fxSource === 'live'
                  ? `Live FX rates (${exchangeRates.lastUpdated})`
                  : fxSource === 'manual'
                    ? 'Manual FX rates'
                    : `Demonstration FX rates (${exchangeRates.lastUpdated})`}
              </SemanticLabel>
            );
          })()}
        </div>

        {!dest.costEstimate && (
          <div className="flex items-start gap-2.5 rounded-xl border border-[#B45309]/25 bg-[#B45309]/8 p-3 text-xs text-[#1C1917] dark:border-[#F59E0B]/30 dark:bg-[#F59E0B]/10 dark:text-[#F5F2EB]">
            <Info
              className="h-4 w-4 shrink-0 mt-0.5 text-[#B45309] dark:text-[#F59E0B]"
              strokeWidth={1.5}
            />
            <span className="text-[#57534E] dark:text-[#A8A29E]">
              Destination cost data for {dest.city} is currently marked as Unknown / awaiting research. Default editable placeholder values are shown — customise every field below or select your own saved places.
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label
              htmlFor="calc-dest"
              className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]"
            >
              Destination
            </label>
            <select
              id="calc-dest"
              value={destId}
              onChange={(e) => setDestId(e.target.value)}
              className="we-input mt-1 w-full px-3 py-2 text-sm"
            >
              {allDestinations.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.city}, {d.country}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
              Lifestyle tier
            </label>
            <div className="mt-1 flex items-center gap-1.5 rounded-[10px] bg-[#EFECE6] p-1 dark:bg-[#2A2723]">
              {(
                [
                  { id: 'budget', label: 'Budget' },
                  { id: 'comfortable', label: 'Comfort' },
                  { id: 'higher_comfort', label: 'Higher' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTier(t.id)}
                  className={`flex-1 rounded-full py-1 text-xs font-medium transition-colors duration-150 ${
                    tier === t.id
                      ? 'we-chip-sage font-semibold'
                      : 'text-[#57534E] hover:text-[#1C1917] dark:text-[#A8A29E] dark:hover:text-[#F5F2EB]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="calc-days"
              className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]"
            >
              Stay duration (days)
            </label>
            <input
              id="calc-days"
              type="number"
              min={1}
              max={365}
              value={stayDays}
              onChange={(e) => setStayDays(Math.max(1, Number(e.target.value) || 30))}
              className="we-input mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums"
            />
          </div>

          <div>
            <label
              htmlFor="calc-cur"
              className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]"
            >
              Display currency
            </label>
            <select
              id="calc-cur"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              className="we-input mt-1 w-full px-3 py-2 text-sm font-mono"
            >
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Link Real Saved Places */}
        <div className="grid grid-cols-1 gap-3 border-t border-[#E2DDD5] pt-4 md:grid-cols-3 dark:border-[#332F2A]">
          <div>
            <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
              Override with saved accommodation
            </label>
            <select
              value={selectedAccomId}
              onChange={(e) => setSelectedAccomId(e.target.value)}
              className="we-input mt-1 w-full px-3 py-2 text-xs"
            >
              <option value="">Use tier estimate</option>
              {accomPlaces.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.accommodationDetails?.coworkingIncluded ? ' (incl. coworking)' : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
              Override with saved coworking
            </label>
            <select
              value={selectedCoworkingId}
              onChange={(e) => setSelectedCoworkingId(e.target.value)}
              className="we-input mt-1 w-full px-3 py-2 text-xs"
            >
              <option value="">Use tier estimate</option>
              {coworkingPlaces.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
              Override with saved gym
            </label>
            <select
              value={selectedGymId}
              onChange={(e) => setSelectedGymId(e.target.value)}
              className="we-input mt-1 w-full px-3 py-2 text-xs"
            >
              <option value="">Use tier estimate</option>
              {gymPlaces.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {summary.avoidedDoubleCountingItems.length > 0 && (
          <div className="flex items-center gap-2 rounded-xl border border-[#2F5D50]/25 bg-[#2F5D50]/10 px-3.5 py-2.5 text-xs text-[#2F5D50] dark:border-[#52947E]/30 dark:bg-[#52947E]/15 dark:text-[#52947E]">
            <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            <span>
              Automatic double-counting protection active: {summary.avoidedDoubleCountingItems.join(', ')} set to{' '}
              <span className="font-mono tabular-nums">{formatMoney(0, currency)}</span>.
            </span>
          </div>
        )}
      </div>

      {/* Sleek 4px Budget Target Tracker */}
      {targetBudgetInDisplayCurrency > 0 && (
        <div className="we-card p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
                Monthly Budget Target Utilisation
              </span>
              <SemanticLabel tone={isOverBudget ? 'red' : isNearBudget ? 'amber' : 'green'}>
                {isOverBudget
                  ? `${formatMoney(summary.monthlyTotal - targetBudgetInDisplayCurrency, currency)} over target`
                  : isNearBudget
                    ? `${budgetUsagePct}% of target`
                    : `${formatMoney(targetBudgetInDisplayCurrency - summary.monthlyTotal, currency)} headroom`}
              </SemanticLabel>
            </div>
            <span className="text-xs font-mono tabular-nums text-[#57534E] dark:text-[#A8A29E]">
              {formatMoney(summary.monthlyTotal, currency)} /{' '}
              {formatMoney(targetBudgetInDisplayCurrency, currency)}
            </span>
          </div>
          <div className="we-progress-track">
            <div
              style={{ width: `${Math.min(100, budgetUsagePct)}%` }}
              className={`we-progress-fill ${
                isOverBudget
                  ? 'bg-[#B91C1C] dark:bg-[#EF4444]'
                  : isNearBudget
                    ? 'bg-[#B45309] dark:bg-[#F59E0B]'
                    : 'bg-[#2F5D50] dark:bg-[#52947E]'
              }`}
            />
          </div>
        </div>
      )}

      {/* KPI Totals */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="we-card p-4">
          <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">Estimated Monthly Total</p>
          <p
            data-testid="calc-monthly-total"
            className={`mt-1 text-2xl font-bold font-mono tabular-nums ${
              isOverBudget
                ? 'text-[#B91C1C] dark:text-[#EF4444]'
                : 'text-[#1C1917] dark:text-[#F5F2EB]'
            }`}
          >
            {formatMoney(summary.monthlyTotal, currency)}
          </p>
          <p className="mt-0.5 text-[11px] text-[#57534E] dark:text-[#A8A29E] font-mono tabular-nums">
            Includes {assumptions.emergencyContingencyPct}% contingency
          </p>
        </div>
        <div className="we-card p-4">
          <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">Weekly Cost</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#1C1917] dark:text-[#F5F2EB]">
            {formatMoney(summary.weeklyTotal, currency)}
          </p>
          <p className="mt-0.5 text-[11px] text-[#57534E] dark:text-[#A8A29E]">Recurring average</p>
        </div>
        <div className="we-card p-4">
          <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">Daily Cost</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#1C1917] dark:text-[#F5F2EB]">
            {formatMoney(summary.dailyTotal, currency)}
          </p>
          <p className="mt-0.5 text-[11px] text-[#57534E] dark:text-[#A8A29E]">
            Per day on the ground
          </p>
        </div>
        <div className="rounded-2xl border border-[#2F5D50]/30 bg-[#2F5D50]/10 p-4 dark:border-[#52947E]/35 dark:bg-[#52947E]/12">
          <p className="text-xs font-medium text-[#2F5D50] dark:text-[#52947E]">
            Total {stayDays}-Day Trip
          </p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#2F5D50] dark:text-[#52947E]">
            {formatMoney(summary.tripTotal, currency)}
          </p>
          <p className="mt-0.5 text-[11px] text-[#2F5D50]/80 dark:text-[#52947E]/85">
            Includes flights &amp; visa fees
          </p>
        </div>
      </div>

      {/* Editable Assumptions + Live Breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="we-card p-5">
          <h4 className="font-display text-sm font-bold text-[#1C1917] dark:text-[#F5F2EB] mb-3">
            Editable Monthly &amp; Trip Assumptions ({currency})
          </h4>
          <div className="grid grid-cols-2 gap-3">
            {(
              [
                ['accommodation', 'Accommodation / mo'],
                ['coworking', 'Coworking / mo'],
                ['gym', 'Gym & fitness / mo'],
                ['food', 'Food & dining / mo'],
                ['groceries', 'Groceries / mo'],
                ['localTransport', 'Local transport / mo'],
                ['mobileData', 'Mobile data / mo'],
                ['utilities', 'Utilities / mo'],
                ['laundry', 'Laundry / mo'],
                ['entertainment', 'Entertainment / mo'],
                ['travelInsurance', 'Insurance / mo'],
                ['visaFees', 'Visa fees (one-off)'],
                ['flights', 'Flights / transport (one-off)'],
                ['emergencyContingencyPct', 'Contingency (%)'],
              ] as [keyof CustomBudgetAssumptions, string][]
            ).map(([field, label]) => (
              <div key={field}>
                <label className="block text-[11px] font-medium text-[#57534E] dark:text-[#A8A29E]">
                  {label}
                </label>
                <input
                  type="number"
                  min={0}
                  value={assumptions[field]}
                  onChange={(e) => updateField(field, e.target.value)}
                  className="we-input mt-1 w-full px-2.5 py-1.5 text-sm font-mono tabular-nums"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="we-card p-5">
          <h4 className="font-display text-sm font-bold text-[#1C1917] dark:text-[#F5F2EB] mb-3">
            Calculated Monthly Breakdown
          </h4>
          <div className="divide-y divide-[#E2DDD5] text-sm dark:divide-[#332F2A]">
            {summary.breakdown.map((row) => {
              const sharePct =
                summary.monthlyTotal > 0 && !row.includedInAccommodation
                  ? Math.min(100, Math.round((row.monthlyAmount / summary.monthlyTotal) * 100))
                  : 0;
              return (
                <div key={row.label} className="py-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="font-medium text-[#1C1917] dark:text-[#F5F2EB]">{row.label}</p>
                      {row.sourceNote && (
                        <p className="text-[11px] text-[#57534E] dark:text-[#A8A29E]">
                          {row.sourceNote}
                        </p>
                      )}
                    </div>
                    <span className="font-semibold font-mono tabular-nums text-[#1C1917] dark:text-[#F5F2EB] shrink-0">
                      {row.includedInAccommodation
                        ? `Included (${formatMoney(0, currency)})`
                        : formatMoney(row.monthlyAmount, currency)}
                    </span>
                  </div>
                  <div className="we-progress-track">
                    <div
                      style={{ width: `${sharePct}%` }}
                      className="we-progress-fill bg-[#2F5D50]/75 dark:bg-[#52947E]/80"
                    />
                  </div>
                </div>
              );
            })}
            <div className="flex items-center justify-between py-2.5 text-[#57534E] dark:text-[#A8A29E]">
              <span>Emergency contingency ({assumptions.emergencyContingencyPct}%)</span>
              <span className="font-semibold font-mono tabular-nums text-[#1C1917] dark:text-[#F5F2EB]">
                {formatMoney(summary.monthlyContingency, currency)}
              </span>
            </div>
            <div className="flex items-center justify-between pt-3 font-bold text-[#1C1917] dark:text-[#F5F2EB]">
              <span>Total Monthly Budget</span>
              <span className="font-mono tabular-nums">
                {formatMoney(summary.monthlyTotal, currency)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
