import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Briefcase,
  Calculator,
  Calendar as CalendarIcon,
  CheckSquare,
  Clock,
  Layers,
  Map as MapIcon,
  Plus,
  Receipt,
  ShieldCheck,
  Square,
  Trash2,
  Wallet,
} from 'lucide-react';
import { useNomad } from '../../context/NomadContext';
import type { CurrencyCode, DestinationStay, ExpenseItem, SavedPlace, Trip } from '../../types/nomad';
import { createDefaultReadinessChecklist } from '../../data/seedData';
import {
  calculateLifestylePlanMonthlyTotal,
  convertCurrency,
  formatMoney,
} from '../../utils/budgetEngine';
import { convertWorkingHours } from '../../utils/timezoneEngine';
import { calculateNights, validateTripAdvisories } from '../../utils/tripValidator';
import { InteractiveMap } from '../shared/InteractiveMap';
import { SemanticLabel } from '../shared/StatusText';
import { LifestylePlansPanel } from './trips/LifestylePlansPanel';
import { WorkingHoursPanel } from './trips/WorkingHoursPanel';
import { CostCalculatorPanel } from './trips/CostCalculatorPanel';
import { VisaTrackerPanel } from './trips/VisaTrackerPanel';

type TripsSubTab = 'itineraries' | 'lifestyle' | 'hours' | 'costs' | 'visas';
type ItineraryViewMode = 'timeline' | 'calendar' | 'map' | 'cards' | 'budget';

interface TripsViewProps {
  onOpenDestination: (destinationId: string) => void;
}

export const TripsView: React.FC<TripsViewProps> = ({ onOpenDestination }) => {
  const {
    state,
    allDestinations,
    upsertTrip,
    deleteTrip,
    updateStayInTrip,
    addExpenseToTrip,
    deleteExpenseFromTrip,
  } = useNomad();
  const { trips, savedPlaces, lifestylePlans, preferences, exchangeRates, theme } = state;

  const [subTab, setSubTab] = useState<TripsSubTab>('itineraries');
  const [selectedTripId, setSelectedTripId] = useState<string>(trips[0]?.id || '');
  const [viewMode, setViewMode] = useState<ItineraryViewMode>('timeline');

  // Create new trip form
  const [showNewTrip, setShowNewTrip] = useState(false);
  const [newTripName, setNewTripName] = useState('');
  const [newTripDesc, setNewTripDesc] = useState('');
  const [newTripFirstDestId, setNewTripFirstDestId] = useState('chiang-mai');

  // Add stay form
  const [showAddStay, setShowAddStay] = useState(false);
  const [stayDestId, setStayDestId] = useState('chiang-mai');
  const [stayArrival, setStayArrival] = useState('2026-05-01');
  const [stayDeparture, setStayDeparture] = useState('2026-05-31');

  // Expense form
  const [expDesc, setExpDesc] = useState('');
  const [expCategory, setExpCategory] = useState('Accommodation');
  const [expAmount, setExpAmount] = useState('');
  const [expCurrency, setExpCurrency] = useState<CurrencyCode>(preferences.preferredCurrency);

  const activeTrip = useMemo(
    () => trips.find((t) => t.id === selectedTripId) || trips[0] || null,
    [trips, selectedTripId]
  );

  const advisories = useMemo(() => {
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

  // Places for map view of the active trip
  const tripMapPlaces = useMemo<SavedPlace[]>(() => {
    if (!activeTrip) return [];
    const items: SavedPlace[] = [];
    for (const stay of activeTrip.stays) {
      const dest = allDestinations.find((d) => d.id === stay.destinationId);
      if (dest) {
        items.push({
          id: `trip-stop-${stay.id}`,
          name: `${stay.city} (${stay.arrivalDate})`,
          category: 'custom',
          country: stay.country,
          city: stay.city,
          destinationId: stay.destinationId,
          lat: dest.lat,
          lng: dest.lng,
          providerLinks: [],
          photoUrls: [],
          notes: stay.notes,
          priceCurrency: preferences.preferredCurrency,
          pricingFrequency: 'month',
          datePrices: [],
          tags: [],
          source: 'Trip Itinerary',
          priority: 'high',
          status: 'booked',
          collectionIds: [],
          tripIds: [activeTrip.id],
          createdAt: activeTrip.createdAt,
          updatedAt: activeTrip.updatedAt,
        });
      }
      const linkedIds = [stay.accommodationPlaceId, stay.coworkingPlaceId, stay.gymPlaceId].filter(
        Boolean
      ) as string[];
      for (const lid of linkedIds) {
        const p = savedPlaces.find((sp) => sp.id === lid);
        if (p && !items.some((x) => x.id === p.id)) items.push(p);
      }
    }
    return items;
  }, [activeTrip, allDestinations, savedPlaces, preferences.preferredCurrency]);

  const handleCreateTrip = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTripName.trim()) return;
    const now = new Date().toISOString();
    const firstDest =
      allDestinations.find((d) => d.id === newTripFirstDestId) || allDestinations[0];
    const matchingPlan = lifestylePlans.find((p) => p.destinationId === firstDest.id);
    const created: Trip = {
      id: `trip-${Date.now()}`,
      name: newTripName.trim(),
      description: newTripDesc.trim() || 'Multi-destination remote-work itinerary.',
      stays: [
        {
          id: `stay-${Date.now()}`,
          destinationId: firstDest.id,
          country: firstDest.country,
          city: firstDest.city,
          arrivalDate: '2026-06-01',
          departureDate: '2026-07-01',
          lifestylePlanId: matchingPlan?.id,
          visaStatus: 'not_checked',
          transportBooked: false,
          notes: '',
          checklist: createDefaultReadinessChecklist(['destination_researched']),
        },
      ],
      expenses: [],
      createdAt: now,
      updatedAt: now,
    };
    upsertTrip(created);
    setSelectedTripId(created.id);
    setNewTripName('');
    setNewTripDesc('');
    setShowNewTrip(false);
  };

  const handleAddStay = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTrip) return;
    const dest = allDestinations.find((d) => d.id === stayDestId);
    if (!dest) return;
    const matchingPlan = lifestylePlans.find((p) => p.destinationId === dest.id);
    const newStay: DestinationStay = {
      id: `stay-${Date.now()}`,
      destinationId: dest.id,
      country: dest.country,
      city: dest.city,
      arrivalDate: stayArrival,
      departureDate: stayDeparture,
      lifestylePlanId: matchingPlan?.id,
      visaStatus: 'not_checked',
      transportBooked: false,
      notes: '',
      checklist: createDefaultReadinessChecklist(['destination_researched']),
    };
    upsertTrip({
      ...activeTrip,
      stays: [...activeTrip.stays, newStay],
    });
    setShowAddStay(false);
  };

  const handleMoveStay = (index: number, direction: -1 | 1) => {
    if (!activeTrip) return;
    const target = index + direction;
    if (target < 0 || target >= activeTrip.stays.length) return;
    const nextStays = [...activeTrip.stays];
    const [moved] = nextStays.splice(index, 1);
    nextStays.splice(target, 0, moved);
    upsertTrip({ ...activeTrip, stays: nextStays });
  };

  const handleRemoveStay = (stayId: string) => {
    if (!activeTrip) return;
    upsertTrip({
      ...activeTrip,
      stays: activeTrip.stays.filter((s) => s.id !== stayId),
    });
  };

  const handleAddExpense = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTrip || !expDesc.trim() || !expAmount) return;
    const item: ExpenseItem = {
      id: `exp-${Date.now()}`,
      stayId: activeTrip.stays[0]?.id || '',
      category: expCategory,
      description: expDesc.trim(),
      amount: Math.max(0, Number(expAmount) || 0),
      currency: expCurrency,
      date: new Date().toISOString().slice(0, 10),
    };
    addExpenseToTrip(activeTrip.id, item);
    setExpDesc('');
    setExpAmount('');
  };

  const budgetTotals = useMemo(() => {
    if (!activeTrip) return { planned: 0, actual: 0, totalNights: 0 };
    let planned = 0;
    let totalNights = 0;
    for (const stay of activeTrip.stays) {
      const nights = calculateNights(stay.arrivalDate, stay.departureDate) || 30;
      totalNights += nights;
      const plan = lifestylePlans.find((p) => p.id === stay.lifestylePlanId);
      const monthly = plan
        ? calculateLifestylePlanMonthlyTotal(plan, preferences.preferredCurrency, exchangeRates)
            .total
        : stay.estimatedMonthlyBudgetGBP
          ? convertCurrency(
              stay.estimatedMonthlyBudgetGBP,
              'GBP',
              preferences.preferredCurrency,
              exchangeRates
            )
          : preferences.monthlyBudget;
      planned += (monthly / 30) * nights;
    }
    const actual = activeTrip.expenses.reduce(
      (sum, e) => sum + convertCurrency(e.amount, e.currency, preferences.preferredCurrency, exchangeRates),
      0
    );
    return { planned: Math.round(planned), actual: Math.round(actual), totalNights };
  }, [activeTrip, lifestylePlans, preferences, exchangeRates]);

  return (
    <div className="space-y-6">
      {/* Section Header & Sub-Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Trips & Lifestyle Planning
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Multi-destination itineraries, city lifestyle plans, DST-aware working hours, budgets, and visa tracking.
          </p>
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Trip planning tools"
        className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-slate-900"
      >
        {(
          [
            { id: 'itineraries', label: 'Itineraries', icon: Briefcase },
            { id: 'lifestyle', label: 'Lifestyle Plans', icon: Layers },
            { id: 'hours', label: 'Working Hours', icon: Clock },
            { id: 'costs', label: 'Cost Calculator', icon: Calculator },
            { id: 'visas', label: 'Visa Tracker', icon: ShieldCheck },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#0F1E36] text-white dark:bg-teal-600'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Sub-tab Content */}
      {subTab === 'lifestyle' && <LifestylePlansPanel />}
      {subTab === 'hours' && <WorkingHoursPanel />}
      {subTab === 'costs' && <CostCalculatorPanel />}
      {subTab === 'visas' && <VisaTrackerPanel />}

      {subTab === 'itineraries' && (
        <div className="space-y-6">
          {/* Trip Selector Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center gap-2">
              {trips.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedTripId(t.id)}
                  className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                    activeTrip?.id === t.id
                      ? 'bg-[#0F1E36] text-white dark:bg-teal-600'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {t.name} ({t.stays.length} {t.stays.length === 1 ? 'stop' : 'stops'})
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowNewTrip((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-700"
              >
                <Plus className="h-3.5 w-3.5" />
                New Trip
              </button>
              {activeTrip && trips.length > 1 && (
                <button
                  type="button"
                  onClick={() => deleteTrip(activeTrip.id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-2 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-red-900 dark:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              )}
            </div>
          </div>

          {/* New Trip Form */}
          {showNewTrip && (
            <form
              onSubmit={handleCreateTrip}
              className="rounded-2xl border border-teal-200 bg-white p-5 space-y-4 dark:border-teal-900/60 dark:bg-slate-900"
            >
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Create Multi-Destination Trip
              </h3>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Trip name
                  </label>
                  <input
                    type="text"
                    required
                    value={newTripName}
                    onChange={(e) => setNewTripName(e.target.value)}
                    placeholder="e.g. Autumn Chiang Mai & Tokyo Workation"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    First destination
                  </label>
                  <select
                    value={newTripFirstDestId}
                    onChange={(e) => setNewTripFirstDestId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    {allDestinations.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.city}, {d.country}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Description (optional)
                  </label>
                  <input
                    type="text"
                    value={newTripDesc}
                    onChange={(e) => setNewTripDesc(e.target.value)}
                    placeholder="Remote work goals or theme"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewTrip(false)}
                  className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700"
                >
                  Create Trip
                </button>
              </div>
            </form>
          )}

          {activeTrip && (
            <>
              {/* Active Trip Summary + View Mode Switcher */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                        {activeTrip.name}
                      </h2>
                      {activeTrip.isDemonstration && <SemanticLabel tone="grey">Demo trip</SemanticLabel>}
                    </div>
                    {activeTrip.description && (
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {activeTrip.description}
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                      <span>
                        <strong>{activeTrip.stays.length}</strong> destinations ·{' '}
                        <strong>{budgetTotals.totalNights}</strong> nights
                      </span>
                      <span>
                        Planned:{' '}
                        <strong>
                          {formatMoney(budgetTotals.planned, preferences.preferredCurrency)}
                        </strong>
                      </span>
                      <span>
                        Logged expenses:{' '}
                        <strong>
                          {formatMoney(budgetTotals.actual, preferences.preferredCurrency)}
                        </strong>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                      {(
                        [
                          { id: 'timeline', label: 'Timeline' },
                          { id: 'calendar', label: 'Calendar' },
                          { id: 'map', label: 'Map' },
                          { id: 'cards', label: 'Cards' },
                          { id: 'budget', label: 'Budget' },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setViewMode(m.id)}
                          className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                            viewMode === m.id
                              ? 'bg-white text-slate-900 shadow-xs dark:bg-teal-600 dark:text-white'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowAddStay((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#0F1E36] px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-teal-600"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Stop
                    </button>
                  </div>
                </div>

                {/* Add Stop Inline Form */}
                {showAddStay && (
                  <form
                    onSubmit={handleAddStay}
                    className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-4 dark:border-slate-700 dark:bg-slate-800/60"
                  >
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        Destination
                      </label>
                      <select
                        value={stayDestId}
                        onChange={(e) => setStayDestId(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      >
                        {allDestinations.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.city}, {d.country}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        Arrival date
                      </label>
                      <input
                        type="date"
                        required
                        value={stayArrival}
                        onChange={(e) => setStayArrival(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        Departure date
                      </label>
                      <input
                        type="date"
                        required
                        value={stayDeparture}
                        onChange={(e) => setStayDeparture(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                    <div className="flex items-end gap-2">
                      <button
                        type="submit"
                        className="flex-1 rounded-lg bg-teal-600 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
                      >
                        Add Stop
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowAddStay(false)}
                        className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-600"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}

                {/* Advisory Warnings Banner */}
                {advisories.length > 0 && (
                  <div className="space-y-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Live Trip Advisory Warnings ({advisories.length})
                    </h3>
                    <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                      {advisories.map((warn) => (
                        <div
                          key={warn.id}
                          className={`flex items-start gap-2.5 rounded-xl border p-3 text-xs ${
                            warn.severity === 'high'
                              ? 'border-red-200 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200'
                              : warn.severity === 'medium'
                                ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200'
                                : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300'
                          }`}
                        >
                          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                          <div>
                            <p className="font-semibold">{warn.title}</p>
                            <p className="mt-0.5 opacity-90">{warn.explanation}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* VIEW MODE: MAP */}
              {viewMode === 'map' && (
                <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <h3 className="mb-3 text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <MapIcon className="h-4 w-4 text-teal-600" />
                    Trip Route & Linked Places Map
                  </h3>
                  <InteractiveMap
                    places={tripMapPlaces}
                    theme={theme}
                    routePlaceIds={activeTrip.stays.map((s) => `trip-stop-${s.id}`)}
                    heightClass="h-[440px]"
                    showWalkingFilter={false}
                  />
                </div>
              )}

              {/* VIEW MODE: CALENDAR */}
              {viewMode === 'calendar' && (
                <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <CalendarIcon className="h-4 w-4 text-teal-600" />
                    Itinerary Schedule Overview
                  </h3>
                  <div className="space-y-3">
                    {activeTrip.stays.map((stay, idx) => {
                      const nights = calculateNights(stay.arrivalDate, stay.departureDate);
                      const plan = lifestylePlans.find((p) => p.id === stay.lifestylePlanId);
                      return (
                        <div
                          key={stay.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800"
                        >
                          <div className="flex items-center gap-3">
                            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0F1E36] text-xs font-bold text-white dark:bg-teal-600">
                              {idx + 1}
                            </span>
                            <div>
                              <p className="text-sm font-bold text-slate-900 dark:text-white">
                                {stay.city}, {stay.country}
                              </p>
                              <p className="text-xs text-slate-500 tabular-nums">
                                {stay.arrivalDate} → {stay.departureDate} ({nights} nights)
                              </p>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <SemanticLabel tone={plan ? 'teal' : 'grey'}>
                              {plan ? plan.name : 'No lifestyle plan'}
                            </SemanticLabel>
                            <SemanticLabel
                              tone={
                                stay.visaStatus === 'approved' ||
                                stay.visaStatus === 'visa_free_confirmed'
                                  ? 'green'
                                  : stay.visaStatus === 'issue_flagged'
                                    ? 'red'
                                    : 'amber'
                              }
                            >
                              Visa: {stay.visaStatus.replace(/_/g, ' ')}
                            </SemanticLabel>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* VIEW MODE: BUDGET SUMMARY & EXPENSE LOGGER */}
              {viewMode === 'budget' && (
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <Wallet className="h-4 w-4 text-teal-600" />
                      Planned vs Actual Spend
                    </h3>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-xl bg-slate-50 p-3.5 dark:bg-slate-800/70">
                        <p className="text-xs text-slate-500">Planned Trip Budget</p>
                        <p className="mt-1 text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                          {formatMoney(budgetTotals.planned, preferences.preferredCurrency)}
                        </p>
                      </div>
                      <div className="rounded-xl bg-slate-50 p-3.5 dark:bg-slate-800/70">
                        <p className="text-xs text-slate-500">Logged Actual Spend</p>
                        <p className="mt-1 text-xl font-bold text-teal-700 dark:text-teal-400 tabular-nums">
                          {formatMoney(budgetTotals.actual, preferences.preferredCurrency)}
                        </p>
                      </div>
                    </div>

                    <form onSubmit={handleAddExpense} className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                      <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Log Trip Expense
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          required
                          value={expDesc}
                          onChange={(e) => setExpDesc(e.target.value)}
                          placeholder="Description (e.g. Flight LHR→CNX)"
                          className="col-span-2 rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                        />
                        <select
                          value={expCategory}
                          onChange={(e) => setExpCategory(e.target.value)}
                          className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                        >
                          <option>Accommodation</option>
                          <option>Flights / Transport</option>
                          <option>Coworking</option>
                          <option>Gym</option>
                          <option>Food & Dining</option>
                          <option>Visa / Insurance</option>
                        </select>
                        <div className="flex gap-1.5">
                          <input
                            type="number"
                            required
                            min={0}
                            value={expAmount}
                            onChange={(e) => setExpAmount(e.target.value)}
                            placeholder="Amount"
                            className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                          />
                          <select
                            value={expCurrency}
                            onChange={(e) => setExpCurrency(e.target.value as CurrencyCode)}
                            className="rounded-lg border border-slate-200 px-2 py-2 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                          >
                            <option value="GBP">GBP</option>
                            <option value="USD">USD</option>
                            <option value="EUR">EUR</option>
                            <option value="THB">THB</option>
                            <option value="VND">VND</option>
                          </select>
                        </div>
                      </div>
                      <button
                        type="submit"
                        className="rounded-lg bg-[#0F1E36] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-teal-600"
                      >
                        Add Expense
                      </button>
                    </form>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2 mb-3">
                      <Receipt className="h-4 w-4 text-teal-600" />
                      Recorded Expenses ({activeTrip.expenses.length})
                    </h3>
                    {activeTrip.expenses.length === 0 ? (
                      <p className="text-xs text-slate-500">No expenses logged yet.</p>
                    ) : (
                      <div className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
                        {activeTrip.expenses.map((exp) => (
                          <div key={exp.id} className="flex items-center justify-between py-2.5">
                            <div>
                              <p className="font-semibold text-slate-900 dark:text-white">
                                {exp.description}
                              </p>
                              <p className="text-slate-500">
                                {exp.category} · {exp.date}
                              </p>
                            </div>
                            <div className="flex items-center gap-3">
                              <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                                {formatMoney(exp.amount, exp.currency)}
                              </span>
                              <button
                                type="button"
                                onClick={() => deleteExpenseFromTrip(activeTrip.id, exp.id)}
                                aria-label={`Delete ${exp.description}`}
                                className="text-red-600 hover:underline dark:text-red-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* VIEW MODES: TIMELINE & CARDS (Detailed Stop Editor) */}
              {(viewMode === 'timeline' || viewMode === 'cards') && (
                <div
                  className={
                    viewMode === 'cards'
                      ? 'grid grid-cols-1 gap-5 lg:grid-cols-2'
                      : 'space-y-5'
                  }
                >
                  {activeTrip.stays.map((stay, idx) => {
                    const dest = allDestinations.find((d) => d.id === stay.destinationId);
                    const nights = calculateNights(stay.arrivalDate, stay.departureDate);
                    const cityPlans = lifestylePlans.filter(
                      (p) => p.destinationId === stay.destinationId
                    );
                    const assignedPlan = lifestylePlans.find((p) => p.id === stay.lifestylePlanId);
                    const assignedPlanCost = assignedPlan
                      ? calculateLifestylePlanMonthlyTotal(
                          assignedPlan,
                          preferences.preferredCurrency,
                          exchangeRates
                        )
                      : null;
                    const cityPlaces = savedPlaces.filter(
                      (p) =>
                        p.destinationId === stay.destinationId ||
                        p.city.toLowerCase() === stay.city.toLowerCase()
                    );
                    const workHours = dest
                      ? convertWorkingHours({
                          employerTimeZone: preferences.employerTimeZone,
                          destinationTimeZone: dest.timeZone,
                          workStart: preferences.workStartTime,
                          workEnd: preferences.workEndTime,
                          dateISO: stay.arrivalDate,
                          maxLocalFinishTime: preferences.maxLocalFinishTime,
                        })
                      : null;

                    const doneChecklistCount = stay.checklist.filter((c) => c.completed).length;

                    return (
                      <div
                        key={stay.id}
                        className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900"
                      >
                        {/* Stop Header */}
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="flex items-start gap-3">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0F1E36] text-xs font-bold text-white dark:bg-teal-600">
                              {idx + 1}
                            </span>
                            <div>
                              <button
                                type="button"
                                onClick={() => onOpenDestination(stay.destinationId)}
                                className="text-left text-base font-bold text-slate-900 hover:text-teal-700 dark:text-white dark:hover:text-teal-400"
                              >
                                {stay.city}, {stay.country}
                              </button>
                              <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                                <span>{nights} nights</span>
                                {workHours && (
                                  <span>
                                    Local work hours: <strong>{workHours.localStart}–{workHours.localEnd}</strong>
                                  </span>
                                )}
                                {assignedPlanCost && (
                                  <span className="text-teal-700 dark:text-teal-400 font-semibold">
                                    Plan: {formatMoney(assignedPlanCost.total, assignedPlanCost.currency)}/mo
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleMoveStay(idx, -1)}
                              disabled={idx === 0}
                              aria-label="Move stop up"
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveStay(idx, 1)}
                              disabled={idx === activeTrip.stays.length - 1}
                              aria-label="Move stop down"
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveStay(stay.id)}
                              aria-label={`Remove ${stay.city}`}
                              className="rounded-lg border border-slate-200 p-1.5 text-red-600 hover:bg-red-50 dark:border-slate-700 dark:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Stay Editable Controls */}
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-500">
                              Arrival
                            </label>
                            <input
                              type="date"
                              value={stay.arrivalDate}
                              onChange={(e) =>
                                updateStayInTrip(activeTrip.id, stay.id, {
                                  arrivalDate: e.target.value,
                                })
                              }
                              className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-500">
                              Departure
                            </label>
                            <input
                              type="date"
                              value={stay.departureDate}
                              onChange={(e) =>
                                updateStayInTrip(activeTrip.id, stay.id, {
                                  departureDate: e.target.value,
                                })
                              }
                              className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-500">
                              Assigned lifestyle plan
                            </label>
                            <select
                              aria-label={`Lifestyle plan for ${stay.city}`}
                              value={stay.lifestylePlanId || ''}
                              onChange={(e) =>
                                updateStayInTrip(activeTrip.id, stay.id, {
                                  lifestylePlanId: e.target.value || undefined,
                                })
                              }
                              className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                            >
                              <option value="">None assigned</option>
                              {cityPlans.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-500">
                              Visa status
                            </label>
                            <select
                              value={stay.visaStatus}
                              onChange={(e) =>
                                updateStayInTrip(activeTrip.id, stay.id, {
                                  visaStatus: e.target.value as DestinationStay['visaStatus'],
                                })
                              }
                              className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                            >
                              <option value="not_checked">Not checked</option>
                              <option value="visa_free_confirmed">Visa-free confirmed</option>
                              <option value="application_in_progress">Application in progress</option>
                              <option value="approved">Visa approved</option>
                              <option value="issue_flagged">Issue flagged</option>
                            </select>
                          </div>
                        </div>

                        {/* Linked Accommodation / Coworking / Gym & Transport */}
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-500">
                              Accommodation
                            </label>
                            <select
                              value={stay.accommodationPlaceId || ''}
                              onChange={(e) =>
                                updateStayInTrip(activeTrip.id, stay.id, {
                                  accommodationPlaceId: e.target.value || undefined,
                                })
                              }
                              className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                            >
                              <option value="">Not assigned</option>
                              {cityPlaces
                                .filter((p) =>
                                  ['apartment', 'coliving', 'hotel', 'hostel'].includes(p.category)
                                )
                                .map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name}
                                  </option>
                                ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-500">
                              Coworking
                            </label>
                            <select
                              value={stay.coworkingPlaceId || ''}
                              onChange={(e) =>
                                updateStayInTrip(activeTrip.id, stay.id, {
                                  coworkingPlaceId: e.target.value || undefined,
                                })
                              }
                              className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                            >
                              <option value="">Not assigned</option>
                              {cityPlaces
                                .filter((p) => p.category === 'coworking')
                                .map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name}
                                  </option>
                                ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-500">
                              Gym
                            </label>
                            <select
                              value={stay.gymPlaceId || ''}
                              onChange={(e) =>
                                updateStayInTrip(activeTrip.id, stay.id, {
                                  gymPlaceId: e.target.value || undefined,
                                })
                              }
                              className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                            >
                              <option value="">Not assigned</option>
                              {cityPlaces
                                .filter((p) => p.category === 'gym')
                                .map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name}
                                  </option>
                                ))}
                            </select>
                          </div>
                          <div className="flex items-end">
                            <label className="flex w-full items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 cursor-pointer dark:border-slate-700 dark:text-slate-300">
                              <input
                                type="checkbox"
                                checked={stay.transportBooked}
                                onChange={(e) =>
                                  updateStayInTrip(activeTrip.id, stay.id, {
                                    transportBooked: e.target.checked,
                                  })
                                }
                                className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                              />
                              Transport booked
                            </label>
                          </div>
                        </div>

                        {/* Collapsible Readiness Checklist */}
                        <details className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                          <summary className="cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                            Preparation & Readiness Checklist ({doneChecklistCount}/{stay.checklist.length} completed)
                          </summary>
                          <div className="mt-3 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                            {stay.checklist.map((item) => (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() =>
                                  updateStayInTrip(activeTrip.id, stay.id, {
                                    checklist: stay.checklist.map((c) =>
                                      c.id === item.id ? { ...c, completed: !c.completed } : c
                                    ),
                                  })
                                }
                                className="flex items-center gap-2 rounded-lg px-2 py-1 text-left text-xs hover:bg-white dark:hover:bg-slate-800"
                              >
                                {item.completed ? (
                                  <CheckSquare className="h-4 w-4 text-teal-600 shrink-0" />
                                ) : (
                                  <Square className="h-4 w-4 text-slate-400 shrink-0" />
                                )}
                                <span
                                  className={
                                    item.completed
                                      ? 'line-through text-slate-400'
                                      : 'text-slate-700 dark:text-slate-200'
                                  }
                                >
                                  {item.label}
                                </span>
                              </button>
                            ))}
                          </div>
                        </details>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};
