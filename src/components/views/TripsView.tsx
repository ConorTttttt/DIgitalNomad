import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Briefcase,
  Calculator,
  Calendar as CalendarIcon,
  CalendarPlus,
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
import { PushTripToCalendarModal } from '../modals/PushTripToCalendarModal';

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
  const [tripToPushCalendar, setTripToPushCalendar] = useState<Trip | null>(null);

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

  const spendPct =
    budgetTotals.planned > 0
      ? Math.round((budgetTotals.actual / budgetTotals.planned) * 100)
      : 0;
  const spendOverrun = budgetTotals.planned > 0 && budgetTotals.actual > budgetTotals.planned;

  return (
    <div className="space-y-6">
      {/* Section Header & Sub-Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-[#1C1917] dark:text-[#F5F2EB]">
            Trips &amp; Lifestyle Planning
          </h1>
          <p className="text-sm text-[#57534E] dark:text-[#A8A29E]">
            Multi-destination itineraries, city lifestyle plans, DST-aware working hours, budgets, and visa tracking.
          </p>
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Trip planning tools"
        className="we-card flex flex-wrap gap-1.5 p-1.5"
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
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs whitespace-nowrap ${
                active
                  ? 'we-chip-sage font-semibold'
                  : 'rounded-full font-medium text-[#57534E] hover:bg-[#EFECE6] hover:text-[#1C1917] transition-colors duration-150 dark:text-[#A8A29E] dark:hover:bg-[#2A2723] dark:hover:text-[#F5F2EB]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" strokeWidth={1.5} />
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
          <div className="we-card flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="flex flex-wrap items-center gap-2">
              {trips.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedTripId(t.id)}
                  className={`px-3.5 py-1.5 text-xs ${
                    activeTrip?.id === t.id
                      ? 'we-chip-sage font-semibold'
                      : 'we-chip-neutral font-medium'
                  }`}
                >
                  {t.name}{' '}
                  <span className="font-mono tabular-nums opacity-80">
                    ({t.stays.length} {t.stays.length === 1 ? 'stop' : 'stops'})
                  </span>
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowNewTrip((v) => !v)}
                className="we-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                New Trip
              </button>
              {activeTrip && trips.length > 1 && (
                <button
                  type="button"
                  onClick={() => deleteTrip(activeTrip.id)}
                  className="inline-flex items-center gap-1 rounded-[10px] border border-[#B91C1C]/30 px-2.5 py-2 text-xs font-medium text-[#B91C1C] hover:bg-[#B91C1C]/10 transition-colors duration-150 dark:border-[#EF4444]/35 dark:text-[#EF4444] dark:hover:bg-[#EF4444]/15"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Delete
                </button>
              )}
            </div>
          </div>

          {/* New Trip Form */}
          {showNewTrip && (
            <form
              onSubmit={handleCreateTrip}
              className="we-card border-[#2F5D50]/35 dark:border-[#52947E]/40 p-5 space-y-4"
            >
              <h3 className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F2EB]">
                Create Multi-Destination Trip
              </h3>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
                    Trip name
                  </label>
                  <input
                    type="text"
                    required
                    value={newTripName}
                    onChange={(e) => setNewTripName(e.target.value)}
                    placeholder="e.g. Autumn Chiang Mai & Tokyo Workation"
                    className="we-input mt-1 w-full px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
                    First destination
                  </label>
                  <select
                    value={newTripFirstDestId}
                    onChange={(e) => setNewTripFirstDestId(e.target.value)}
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
                    Description (optional)
                  </label>
                  <input
                    type="text"
                    value={newTripDesc}
                    onChange={(e) => setNewTripDesc(e.target.value)}
                    placeholder="Remote work goals or theme"
                    className="we-input mt-1 w-full px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewTrip(false)}
                  className="we-btn-secondary px-3.5 py-2 text-xs"
                >
                  Cancel
                </button>
                <button type="submit" className="we-btn-primary px-4 py-2 text-xs">
                  Create Trip
                </button>
              </div>
            </form>
          )}

          {activeTrip && (
            <>
              {/* Active Trip Summary + View Mode Switcher */}
              <div className="we-card p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-lg font-bold text-[#1C1917] dark:text-[#F5F2EB]">
                        {activeTrip.name}
                      </h2>
                      {activeTrip.isDemonstration && (
                        <SemanticLabel tone="amber">Demonstration</SemanticLabel>
                      )}
                    </div>
                    {activeTrip.description && (
                      <p className="mt-0.5 text-xs text-[#57534E] dark:text-[#A8A29E]">
                        {activeTrip.description}
                      </p>
                    )}
                    <div className="mt-2.5 flex flex-wrap gap-4 text-xs text-[#57534E] dark:text-[#A8A29E]">
                      <span>
                        <strong className="font-mono tabular-nums text-[#1C1917] dark:text-[#F5F2EB]">
                          {activeTrip.stays.length}
                        </strong>{' '}
                        destinations ·{' '}
                        <strong className="font-mono tabular-nums text-[#1C1917] dark:text-[#F5F2EB]">
                          {budgetTotals.totalNights}
                        </strong>{' '}
                        nights
                      </span>
                      <span>
                        Planned:{' '}
                        <strong className="font-mono tabular-nums text-[#1C1917] dark:text-[#F5F2EB]">
                          {formatMoney(budgetTotals.planned, preferences.preferredCurrency)}
                        </strong>
                      </span>
                      <span>
                        Logged expenses:{' '}
                        <strong className="font-mono tabular-nums text-[#2F5D50] dark:text-[#52947E]">
                          {formatMoney(budgetTotals.actual, preferences.preferredCurrency)}
                        </strong>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex max-w-full flex-wrap items-center gap-1 rounded-2xl bg-[#EFECE6] p-1 dark:bg-[#2A2723] sm:rounded-full">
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
                          className={`px-2.5 py-1 text-xs font-medium sm:px-3 ${
                            viewMode === m.id
                              ? 'we-chip-sage font-semibold'
                              : 'rounded-full text-[#57534E] hover:text-[#1C1917] transition-colors duration-150 dark:text-[#A8A29E] dark:hover:text-[#F5F2EB]'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => setTripToPushCalendar(activeTrip)}
                      aria-label={`Push ${activeTrip.name} to Google Calendar`}
                      className="we-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold"
                    >
                      <CalendarPlus
                        className="h-3.5 w-3.5 text-[#C2410C] dark:text-[#EA580C]"
                        strokeWidth={1.5}
                      />
                      Push to Calendar
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAddStay((v) => !v)}
                      className="we-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
                    >
                      <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                      Add Stop
                    </button>
                  </div>
                </div>

                {/* Add Stop Inline Form */}
                {showAddStay && (
                  <form
                    onSubmit={handleAddStay}
                    className="grid grid-cols-1 gap-3 rounded-xl border border-[#E2DDD5] bg-[#F7F5F0] p-4 sm:grid-cols-4 dark:border-[#332F2A] dark:bg-[#161513]"
                  >
                    <div>
                      <label className="block text-[11px] font-medium text-[#57534E] dark:text-[#A8A29E]">
                        Destination
                      </label>
                      <select
                        value={stayDestId}
                        onChange={(e) => setStayDestId(e.target.value)}
                        className="we-input mt-1 w-full px-2.5 py-1.5 text-xs"
                      >
                        {allDestinations.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.city}, {d.country}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[#57534E] dark:text-[#A8A29E]">
                        Arrival date
                      </label>
                      <input
                        type="date"
                        required
                        value={stayArrival}
                        onChange={(e) => setStayArrival(e.target.value)}
                        className="we-input mt-1 w-full px-2.5 py-1.5 text-xs font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[#57534E] dark:text-[#A8A29E]">
                        Departure date
                      </label>
                      <input
                        type="date"
                        required
                        value={stayDeparture}
                        onChange={(e) => setStayDeparture(e.target.value)}
                        className="we-input mt-1 w-full px-2.5 py-1.5 text-xs font-mono tabular-nums"
                      />
                    </div>
                    <div className="flex items-end gap-2">
                      <button type="submit" className="we-btn-primary flex-1 py-1.5 text-xs">
                        Add Stop
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowAddStay(false)}
                        className="we-btn-secondary px-2.5 py-1.5 text-xs"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}

                {/* Advisory Warnings Banner */}
                {advisories.length > 0 && (
                  <div className="space-y-2 border-t border-[#E2DDD5] pt-4 dark:border-[#332F2A]">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#57534E] dark:text-[#A8A29E]">
                      Live Trip Advisory Warnings ({advisories.length})
                    </h3>
                    <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                      {advisories.map((warn) => (
                        <div
                          key={warn.id}
                          className={`flex items-start gap-2.5 rounded-xl border p-3 text-xs ${
                            warn.severity === 'high'
                              ? 'border-[#B91C1C]/25 bg-[#B91C1C]/8 text-[#B91C1C] dark:border-[#EF4444]/30 dark:bg-[#EF4444]/12 dark:text-[#EF4444]'
                              : warn.severity === 'medium'
                                ? 'border-[#B45309]/25 bg-[#B45309]/8 text-[#B45309] dark:border-[#F59E0B]/30 dark:bg-[#F59E0B]/12 dark:text-[#F59E0B]'
                                : 'border-[#E2DDD5] bg-[#EFECE6]/70 text-[#57534E] dark:border-[#332F2A] dark:bg-[#2A2723]/70 dark:text-[#A8A29E]'
                          }`}
                        >
                          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" strokeWidth={1.5} />
                          <div>
                            <p className="font-semibold">{warn.title}</p>
                            <p className="mt-0.5 opacity-90 text-[#1C1917] dark:text-[#F5F2EB]">
                              {warn.explanation}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* VIEW MODE: MAP */}
              {viewMode === 'map' && (
                <div className="we-card p-5">
                  <h3 className="mb-3 font-display text-sm font-bold text-[#1C1917] dark:text-[#F5F2EB] flex items-center gap-2">
                    <MapIcon className="h-4 w-4 text-[#2F5D50] dark:text-[#52947E]" strokeWidth={1.5} />
                    Trip Route &amp; Linked Places Map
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
                <div className="we-card p-5 space-y-4">
                  <h3 className="font-display text-sm font-bold text-[#1C1917] dark:text-[#F5F2EB] flex items-center gap-2">
                    <CalendarIcon
                      className="h-4 w-4 text-[#2F5D50] dark:text-[#52947E]"
                      strokeWidth={1.5}
                    />
                    Itinerary Schedule Overview
                  </h3>
                  <div className="space-y-3">
                    {activeTrip.stays.map((stay, idx) => {
                      const nights = calculateNights(stay.arrivalDate, stay.departureDate);
                      const plan = lifestylePlans.find((p) => p.id === stay.lifestylePlanId);
                      return (
                        <div
                          key={stay.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2DDD5] p-4 dark:border-[#332F2A]"
                        >
                          <div className="flex items-center gap-3">
                            <span className="we-chip-sage flex h-8 w-8 items-center justify-center text-xs font-mono font-bold">
                              {idx + 1}
                            </span>
                            <div>
                              <p className="font-display text-sm font-bold text-[#1C1917] dark:text-[#F5F2EB]">
                                {stay.city}, {stay.country}
                              </p>
                              <p className="text-xs text-[#57534E] dark:text-[#A8A29E] font-mono tabular-nums">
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
                  <div className="we-card p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F2EB] flex items-center gap-2">
                        <Wallet
                          className="h-4 w-4 text-[#2F5D50] dark:text-[#52947E]"
                          strokeWidth={1.5}
                        />
                        Planned vs Actual Spend
                      </h3>
                      <SemanticLabel tone={spendOverrun ? 'red' : spendPct >= 85 ? 'amber' : 'green'}>
                        {spendOverrun ? 'Over planned budget' : `${spendPct}% logged`}
                      </SemanticLabel>
                    </div>

                    <div className="we-progress-track">
                      <div
                        style={{ width: `${Math.min(100, spendPct)}%` }}
                        className={`we-progress-fill ${
                          spendOverrun
                            ? 'bg-[#B91C1C] dark:bg-[#EF4444]'
                            : spendPct >= 85
                              ? 'bg-[#B45309] dark:bg-[#F59E0B]'
                              : 'bg-[#2F5D50] dark:bg-[#52947E]'
                        }`}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="we-subsurface p-3.5">
                        <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
                          Planned Trip Budget
                        </p>
                        <p className="mt-1 text-xl font-bold font-mono tabular-nums text-[#1C1917] dark:text-[#F5F2EB]">
                          {formatMoney(budgetTotals.planned, preferences.preferredCurrency)}
                        </p>
                      </div>
                      <div className="we-subsurface p-3.5">
                        <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
                          Logged Actual Spend
                        </p>
                        <p
                          className={`mt-1 text-xl font-bold font-mono tabular-nums ${
                            spendOverrun
                              ? 'text-[#B91C1C] dark:text-[#EF4444]'
                              : 'text-[#2F5D50] dark:text-[#52947E]'
                          }`}
                        >
                          {formatMoney(budgetTotals.actual, preferences.preferredCurrency)}
                        </p>
                      </div>
                    </div>

                    <form
                      onSubmit={handleAddExpense}
                      className="space-y-3 border-t border-[#E2DDD5] pt-4 dark:border-[#332F2A]"
                    >
                      <p className="text-xs font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
                        Log Trip Expense
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          required
                          value={expDesc}
                          onChange={(e) => setExpDesc(e.target.value)}
                          placeholder="Description (e.g. Flight LHR→CNX)"
                          className="we-input col-span-2 px-3 py-2 text-xs"
                        />
                        <select
                          value={expCategory}
                          onChange={(e) => setExpCategory(e.target.value)}
                          className="we-input px-2.5 py-2 text-xs"
                        >
                          <option>Accommodation</option>
                          <option>Flights / Transport</option>
                          <option>Coworking</option>
                          <option>Gym</option>
                          <option>Food &amp; Dining</option>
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
                            className="we-input w-full px-2.5 py-2 text-xs font-mono tabular-nums"
                          />
                          <select
                            value={expCurrency}
                            onChange={(e) => setExpCurrency(e.target.value as CurrencyCode)}
                            className="we-input px-2 py-2 text-xs font-mono"
                          >
                            <option value="GBP">GBP</option>
                            <option value="USD">USD</option>
                            <option value="EUR">EUR</option>
                            <option value="THB">THB</option>
                            <option value="VND">VND</option>
                          </select>
                        </div>
                      </div>
                      <button type="submit" className="we-btn-primary px-4 py-2 text-xs">
                        Add Expense
                      </button>
                    </form>
                  </div>

                  <div className="we-card p-5">
                    <h3 className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F2EB] flex items-center gap-2 mb-3">
                      <Receipt
                        className="h-4 w-4 text-[#2F5D50] dark:text-[#52947E]"
                        strokeWidth={1.5}
                      />
                      Recorded Expenses ({activeTrip.expenses.length})
                    </h3>
                    {activeTrip.expenses.length === 0 ? (
                      <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
                        No expenses logged yet.
                      </p>
                    ) : (
                      <div className="divide-y divide-[#E2DDD5] text-xs dark:divide-[#332F2A]">
                        {activeTrip.expenses.map((exp) => (
                          <div key={exp.id} className="flex items-center justify-between py-2.5">
                            <div>
                              <p className="font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
                                {exp.description}
                              </p>
                              <p className="text-[#57534E] dark:text-[#A8A29E]">
                                {exp.category} ·{' '}
                                <span className="font-mono tabular-nums">{exp.date}</span>
                              </p>
                            </div>
                            <div className="flex items-center gap-3">
                              <span className="font-bold font-mono tabular-nums text-[#1C1917] dark:text-[#F5F2EB]">
                                {formatMoney(exp.amount, exp.currency)}
                              </span>
                              <button
                                type="button"
                                onClick={() => deleteExpenseFromTrip(activeTrip.id, exp.id)}
                                aria-label={`Delete ${exp.description}`}
                                className="rounded-[10px] p-1 text-[#B91C1C] hover:bg-[#B91C1C]/10 transition-colors duration-150 dark:text-[#EF4444] dark:hover:bg-[#EF4444]/15"
                              >
                                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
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
                    const checklistPct =
                      stay.checklist.length > 0
                        ? Math.round((doneChecklistCount / stay.checklist.length) * 100)
                        : 0;

                    return (
                      <div key={stay.id} className="we-card p-5 space-y-4">
                        {/* Stop Header */}
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="flex items-start gap-3">
                            <span className="we-chip-sage flex h-8 w-8 shrink-0 items-center justify-center text-xs font-mono font-bold">
                              {idx + 1}
                            </span>
                            <div>
                              <button
                                type="button"
                                onClick={() => onOpenDestination(stay.destinationId)}
                                className="font-display text-left text-base font-bold text-[#1C1917] hover:text-[#2F5D50] transition-colors duration-150 dark:text-[#F5F2EB] dark:hover:text-[#52947E]"
                              >
                                {stay.city}, {stay.country}
                              </button>
                              <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-[#57534E] dark:text-[#A8A29E]">
                                <span className="font-mono tabular-nums">{nights} nights</span>
                                {workHours && (
                                  <span>
                                    Local work:{' '}
                                    <strong className="font-mono tabular-nums text-[#1C1917] dark:text-[#F5F2EB]">
                                      {workHours.localStart}–{workHours.localEnd}
                                    </strong>
                                  </span>
                                )}
                                {assignedPlanCost && (
                                  <span className="text-[#2F5D50] dark:text-[#52947E] font-semibold font-mono tabular-nums">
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
                              className="we-btn-secondary p-1.5 disabled:opacity-40"
                            >
                              <ArrowUp className="h-3.5 w-3.5" strokeWidth={1.5} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveStay(idx, 1)}
                              disabled={idx === activeTrip.stays.length - 1}
                              aria-label="Move stop down"
                              className="we-btn-secondary p-1.5 disabled:opacity-40"
                            >
                              <ArrowDown className="h-3.5 w-3.5" strokeWidth={1.5} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveStay(stay.id)}
                              aria-label={`Remove ${stay.city}`}
                              className="rounded-[10px] border border-[#E2DDD5] p-1.5 text-[#B91C1C] hover:bg-[#B91C1C]/10 transition-colors duration-150 dark:border-[#332F2A] dark:text-[#EF4444] dark:hover:bg-[#EF4444]/15"
                            >
                              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                            </button>
                          </div>
                        </div>

                        {/* Stay Editable Controls */}
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                          <div>
                            <label className="block text-[11px] font-medium text-[#57534E] dark:text-[#A8A29E]">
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
                              className="we-input mt-1 w-full px-2.5 py-1.5 text-xs font-mono tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-[#57534E] dark:text-[#A8A29E]">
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
                              className="we-input mt-1 w-full px-2.5 py-1.5 text-xs font-mono tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-[#57534E] dark:text-[#A8A29E]">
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
                              className="we-input mt-1 w-full px-2.5 py-1.5 text-xs"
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
                            <label className="block text-[11px] font-medium text-[#57534E] dark:text-[#A8A29E]">
                              Visa status
                            </label>
                            <select
                              value={stay.visaStatus}
                              onChange={(e) =>
                                updateStayInTrip(activeTrip.id, stay.id, {
                                  visaStatus: e.target.value as DestinationStay['visaStatus'],
                                })
                              }
                              className="we-input mt-1 w-full px-2.5 py-1.5 text-xs"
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
                            <label className="block text-[11px] font-medium text-[#57534E] dark:text-[#A8A29E]">
                              Accommodation
                            </label>
                            <select
                              value={stay.accommodationPlaceId || ''}
                              onChange={(e) =>
                                updateStayInTrip(activeTrip.id, stay.id, {
                                  accommodationPlaceId: e.target.value || undefined,
                                })
                              }
                              className="we-input mt-1 w-full px-2.5 py-1.5 text-xs"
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
                            <label className="block text-[11px] font-medium text-[#57534E] dark:text-[#A8A29E]">
                              Coworking
                            </label>
                            <select
                              value={stay.coworkingPlaceId || ''}
                              onChange={(e) =>
                                updateStayInTrip(activeTrip.id, stay.id, {
                                  coworkingPlaceId: e.target.value || undefined,
                                })
                              }
                              className="we-input mt-1 w-full px-2.5 py-1.5 text-xs"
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
                            <label className="block text-[11px] font-medium text-[#57534E] dark:text-[#A8A29E]">
                              Gym
                            </label>
                            <select
                              value={stay.gymPlaceId || ''}
                              onChange={(e) =>
                                updateStayInTrip(activeTrip.id, stay.id, {
                                  gymPlaceId: e.target.value || undefined,
                                })
                              }
                              className="we-input mt-1 w-full px-2.5 py-1.5 text-xs"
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
                            <label className="flex w-full items-center gap-2 rounded-[10px] bg-[#EFECE6] px-3 py-2 text-xs font-medium text-[#1C1917] cursor-pointer dark:bg-[#2A2723] dark:text-[#F5F2EB]">
                              <input
                                type="checkbox"
                                checked={stay.transportBooked}
                                onChange={(e) =>
                                  updateStayInTrip(activeTrip.id, stay.id, {
                                    transportBooked: e.target.checked,
                                  })
                                }
                                className="h-3.5 w-3.5 rounded accent-[#2F5D50] dark:accent-[#52947E]"
                              />
                              Transport booked
                            </label>
                          </div>
                        </div>

                        {/* Collapsible Readiness Checklist with 4px progress bar */}
                        <details className="rounded-xl border border-[#E2DDD5] bg-[#F7F5F0]/70 p-3 dark:border-[#332F2A] dark:bg-[#161513]/60">
                          <summary className="cursor-pointer list-none">
                            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
                              <span>Preparation &amp; Readiness Checklist</span>
                              <span className="font-mono tabular-nums text-[#2F5D50] dark:text-[#52947E]">
                                {doneChecklistCount}/{stay.checklist.length} ({checklistPct}%)
                              </span>
                            </div>
                            <div className="mt-2 we-progress-track">
                              <div
                                style={{ width: `${checklistPct}%` }}
                                className="we-progress-fill bg-[#2F5D50] dark:bg-[#52947E]"
                              />
                            </div>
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
                                className="flex items-center gap-2 rounded-[10px] px-2 py-1.5 text-left text-xs hover:bg-white transition-colors duration-150 dark:hover:bg-[#201E1B]"
                              >
                                {item.completed ? (
                                  <CheckSquare
                                    className="h-4 w-4 text-[#2F5D50] dark:text-[#52947E] shrink-0"
                                    strokeWidth={1.5}
                                  />
                                ) : (
                                  <Square
                                    className="h-4 w-4 text-[#57534E] dark:text-[#A8A29E] shrink-0"
                                    strokeWidth={1.5}
                                  />
                                )}
                                <span
                                  className={
                                    item.completed
                                      ? 'line-through text-[#57534E] dark:text-[#A8A29E]'
                                      : 'text-[#1C1917] dark:text-[#F5F2EB]'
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

      <PushTripToCalendarModal
        trip={tripToPushCalendar}
        onClose={() => setTripToPushCalendar(null)}
      />
    </div>
  );
};
