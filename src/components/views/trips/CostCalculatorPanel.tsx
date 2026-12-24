import React, { useEffect, useMemo, useState } from 'react';
import { Calculator, CheckCircle2, Info } from 'lucide-react';
import { useNomad } from '../../../context/NomadContext';
import type { CurrencyCode } from '../../../types/nomad';
import {
  buildAssumptionsFromEstimate,
  calculateDestinationBudget,
  formatMoney,
  type BudgetTier,
  type CustomBudgetAssumptions,
} from '../../../utils/budgetEngine';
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

  const updateField = (field: keyof CustomBudgetAssumptions, val: string) => {
    setAssumptions((prev) => ({ ...prev, [field]: Math.max(0, Number(val) || 0) }));
  };

  return (
    <div className="space-y-6">
      {/* Top Selectors */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Calculator className="h-4 w-4 text-teal-600" />
            Cost-of-Living & Trip Budget Calculator
          </h3>
          <SemanticLabel tone={exchangeRates.mode === 'manual' ? 'teal' : 'amber'}>
            {exchangeRates.mode === 'manual'
              ? 'Manual exchange rates'
              : `Demonstration FX rates (${exchangeRates.lastUpdated})`}
          </SemanticLabel>
        </div>

        {!dest.costEstimate && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            <Info className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              Destination cost data for {dest.city} is currently marked as Unknown / awaiting research. Default editable placeholder values are shown — customise every field below or select your own saved places.
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="calc-dest" className="block text-xs font-medium text-slate-500 dark:text-slate-400">
              Destination
            </label>
            <select
              id="calc-dest"
              value={destId}
              onChange={(e) => setDestId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              {allDestinations.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.city}, {d.country}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400">
              Lifestyle tier
            </label>
            <div className="mt-1 grid grid-cols-3 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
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
                  className={`rounded-md py-1.5 text-xs font-medium ${
                    tier === t.id
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-teal-600 dark:text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="calc-days" className="block text-xs font-medium text-slate-500 dark:text-slate-400">
              Stay duration (days)
            </label>
            <input
              id="calc-days"
              type="number"
              min={1}
              max={365}
              value={stayDays}
              onChange={(e) => setStayDays(Math.max(1, Number(e.target.value) || 30))}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div>
            <label htmlFor="calc-cur" className="block text-xs font-medium text-slate-500 dark:text-slate-400">
              Display currency
            </label>
            <select
              id="calc-cur"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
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
        <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 md:grid-cols-3 dark:border-slate-800">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Override with saved accommodation
            </label>
            <select
              value={selectedAccomId}
              onChange={(e) => setSelectedAccomId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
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
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Override with saved coworking
            </label>
            <select
              value={selectedCoworkingId}
              onChange={(e) => setSelectedCoworkingId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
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
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Override with saved gym
            </label>
            <select
              value={selectedGymId}
              onChange={(e) => setSelectedGymId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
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
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              Automatic double-counting protection active: {summary.avoidedDoubleCountingItems.join(', ')} set to {formatMoney(0, currency)}.
            </span>
          </div>
        )}
      </div>

      {/* KPI Totals */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">Estimated Monthly Total</p>
          <p data-testid="calc-monthly-total" className="mt-1 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {formatMoney(summary.monthlyTotal, currency)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Includes {assumptions.emergencyContingencyPct}% contingency
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">Weekly Cost</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {formatMoney(summary.weeklyTotal, currency)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">Recurring average</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">Daily Cost</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {formatMoney(summary.dailyTotal, currency)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">Per day on the ground</p>
        </div>
        <div className="rounded-2xl border border-teal-200 bg-teal-50/70 p-4 dark:border-teal-900 dark:bg-teal-950/40">
          <p className="text-xs text-teal-800 dark:text-teal-300">Total {stayDays}-Day Trip</p>
          <p className="mt-1 text-2xl font-bold text-teal-900 dark:text-teal-200 tabular-nums">
            {formatMoney(summary.tripTotal, currency)}
          </p>
          <p className="mt-0.5 text-[11px] text-teal-700 dark:text-teal-400">
            Includes flights & visa fees
          </p>
        </div>
      </div>

      {/* Editable Assumptions + Live Breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-3">
            Editable Monthly & Trip Assumptions ({currency})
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
                <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {label}
                </label>
                <input
                  type="number"
                  min={0}
                  value={assumptions[field]}
                  onChange={(e) => updateField(field, e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-3">
            Calculated Monthly Breakdown
          </h4>
          <div className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
            {summary.breakdown.map((row) => (
              <div key={row.label} className="flex items-center justify-between py-2.5">
                <div>
                  <p className="font-medium text-slate-800 dark:text-slate-200">{row.label}</p>
                  {row.sourceNote && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">{row.sourceNote}</p>
                  )}
                </div>
                <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                  {row.includedInAccommodation
                    ? `Included (${formatMoney(0, currency)})`
                    : formatMoney(row.monthlyAmount, currency)}
                </span>
              </div>
            ))}
            <div className="flex items-center justify-between py-2.5 text-slate-600 dark:text-slate-300">
              <span>Emergency contingency ({assumptions.emergencyContingencyPct}%)</span>
              <span className="font-semibold tabular-nums">
                {formatMoney(summary.monthlyContingency, currency)}
              </span>
            </div>
            <div className="flex items-center justify-between pt-3 font-bold text-slate-900 dark:text-white">
              <span>Total Monthly Budget</span>
              <span className="tabular-nums">{formatMoney(summary.monthlyTotal, currency)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
