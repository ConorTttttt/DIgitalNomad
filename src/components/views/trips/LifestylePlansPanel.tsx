import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Footprints,
  MapPin,
  Plus,
  Star,
  Trash2,
} from 'lucide-react';
import { useNomad } from '../../../context/NomadContext';
import type { LifestylePlan, LifestylePlanItem, SavedPlace } from '../../../types/nomad';
import {
  calculateLifestylePlanMonthlyTotal,
  convertCurrency,
  formatMoney,
  normalizePriceToMonthly,
} from '../../../utils/budgetEngine';
import { estimateTravelTimes, haversineDistanceKm } from '../../../utils/linkParser';
import { InteractiveMap } from '../../shared/InteractiveMap';
import { SemanticLabel } from '../../shared/StatusText';

export const LifestylePlansPanel: React.FC = () => {
  const {
    state,
    allDestinations,
    upsertLifestylePlan,
    deleteLifestylePlan,
    setPreferredLifestylePlan,
    updateStayInTrip,
  } = useNomad();
  const { lifestylePlans, savedPlaces, trips, preferences, exchangeRates, theme } = state;

  const [selectedDestId, setSelectedDestId] = useState<string>('chiang-mai');
  const [focusedPlanId, setFocusedPlanId] = useState<string>(lifestylePlans[0]?.id || '');
  const [showBuilder, setShowBuilder] = useState(false);

  // Builder form state
  const [planName, setPlanName] = useState('');
  const [planDesc, setPlanDesc] = useState('');
  const [accomPlaceId, setAccomPlaceId] = useState('');
  const [coworkingPlaceId, setCoworkingPlaceId] = useState('');
  const [gymPlaceId, setGymPlaceId] = useState('');
  const [backupAccomId, setBackupAccomId] = useState('');
  const [backupCoworkingId, setBackupCoworkingId] = useState('');
  const [foodMonthly, setFoodMonthly] = useState('220');
  const [groceriesMonthly, setGroceriesMonthly] = useState('80');
  const [transportMonthly, setTransportMonthly] = useState('55');
  const [utilitiesAndData, setUtilitiesAndData] = useState('65');
  const [insuranceAndOther, setInsuranceAndOther] = useState('140');
  const [assignMessage, setAssignMessage] = useState('');

  const dest = useMemo(
    () => allDestinations.find((d) => d.id === selectedDestId) || allDestinations[0],
    [allDestinations, selectedDestId]
  );

  const cityPlans = useMemo(
    () => lifestylePlans.filter((p) => p.destinationId === selectedDestId),
    [lifestylePlans, selectedDestId]
  );

  const cityPlaces = useMemo(
    () =>
      savedPlaces.filter(
        (p) =>
          p.destinationId === selectedDestId ||
          p.city.toLowerCase() === dest.city.toLowerCase()
      ),
    [savedPlaces, selectedDestId, dest.city]
  );

  const accomOptions = useMemo(
    () =>
      cityPlaces.filter((p) =>
        ['apartment', 'coliving', 'hotel', 'hostel'].includes(p.category)
      ),
    [cityPlaces]
  );
  const coworkingOptions = useMemo(
    () => cityPlaces.filter((p) => p.category === 'coworking'),
    [cityPlaces]
  );
  const gymOptions = useMemo(
    () => cityPlaces.filter((p) => ['gym', 'swimming_pool', 'yoga_studio'].includes(p.category)),
    [cityPlaces]
  );

  const selectedAccomPlace = accomOptions.find((p) => p.id === accomPlaceId);
  const coworkingIncluded = selectedAccomPlace?.accommodationDetails?.coworkingIncluded === true;
  const gymIncluded = selectedAccomPlace?.accommodationDetails?.gymIncluded === true;

  const activeFocusedPlan = useMemo(
    () => cityPlans.find((p) => p.id === focusedPlanId) || cityPlans[0] || null,
    [cityPlans, focusedPlanId]
  );

  const focusedPlanPlaces = useMemo(() => {
    if (!activeFocusedPlan) return [];
    const ids = new Set<string>();
    activeFocusedPlan.items.forEach((i) => {
      if (i.savedPlaceId) ids.add(i.savedPlaceId);
    });
    if (activeFocusedPlan.backupAccommodationPlaceId) {
      ids.add(activeFocusedPlan.backupAccommodationPlaceId);
    }
    if (activeFocusedPlan.backupCoworkingPlaceId) {
      ids.add(activeFocusedPlan.backupCoworkingPlaceId);
    }
    return savedPlaces.filter((p) => ids.has(p.id));
  }, [activeFocusedPlan, savedPlaces]);

  // Walking time distances between primary accommodation and plan coworking/gym
  const planDistances = useMemo(() => {
    if (!activeFocusedPlan) return [];
    const accomItem = activeFocusedPlan.items.find(
      (i) => i.category === 'accommodation' && i.savedPlaceId
    );
    const accomPlace = savedPlaces.find((p) => p.id === accomItem?.savedPlaceId);
    if (!accomPlace || accomPlace.lat === undefined || accomPlace.lng === undefined) return [];

    const others = activeFocusedPlan.items
      .filter((i) => i.category !== 'accommodation' && i.savedPlaceId)
      .map((i) => savedPlaces.find((p) => p.id === i.savedPlaceId))
      .filter(
        (p): p is SavedPlace =>
          Boolean(p && p.id !== accomPlace.id && p.lat !== undefined && p.lng !== undefined)
      );

    return others.map((p) => {
      const dist = haversineDistanceKm(accomPlace.lat!, accomPlace.lng!, p.lat!, p.lng!);
      return {
        from: accomPlace.name,
        to: p.name,
        ...estimateTravelTimes(dist),
      };
    });
  }, [activeFocusedPlan, savedPlaces]);

  const handleCreatePlan = (e: React.FormEvent) => {
    e.preventDefault();
    const now = new Date().toISOString();
    const cur = preferences.preferredCurrency;
    const items: LifestylePlanItem[] = [];

    // Accommodation
    const accom = accomOptions.find((p) => p.id === accomPlaceId);
    const accomRaw = accom
      ? accom.accommodationDetails?.monthlyPrice ??
        normalizePriceToMonthly(accom.price, accom.pricingFrequency, 30) ??
        dest.costEstimate?.accommodationComfortable ??
        550
      : dest.costEstimate?.accommodationComfortable ?? 550;
    const accomCurrency = accom ? accom.priceCurrency : 'GBP';
    items.push({
      id: `item-accom-${Date.now()}`,
      label: accom ? accom.name : `Estimated ${dest.city} apartment`,
      category: 'accommodation',
      monthlyAmount: Math.round(convertCurrency(accomRaw, accomCurrency, cur, exchangeRates)),
      currency: cur,
      savedPlaceId: accom?.id,
    });

    // Coworking (respect anti-double-counting)
    const cw = coworkingOptions.find((p) => p.id === coworkingPlaceId);
    const cwRaw = cw
      ? cw.coworkingDetails?.monthlyMembershipPrice ??
        normalizePriceToMonthly(cw.price, cw.pricingFrequency, 30) ??
        85
      : dest.costEstimate?.coworkingMonthly ?? 85;
    const cwCurrency = cw ? cw.priceCurrency : 'GBP';
    items.push({
      id: `item-cw-${Date.now() + 1}`,
      label: coworkingIncluded
        ? `Coworking (included in ${accom?.name})`
        : cw
          ? cw.name
          : 'Estimated coworking membership',
      category: 'coworking',
      monthlyAmount: coworkingIncluded
        ? 0
        : Math.round(convertCurrency(cwRaw, cwCurrency, cur, exchangeRates)),
      currency: cur,
      savedPlaceId: coworkingIncluded ? accom?.id : cw?.id,
      includedInAccommodation: coworkingIncluded,
    });

    // Gym (respect anti-double-counting)
    const gym = gymOptions.find((p) => p.id === gymPlaceId);
    const gymRaw = gym
      ? gym.gymDetails?.monthlyPrice ??
        normalizePriceToMonthly(gym.price, gym.pricingFrequency, 30) ??
        40
      : dest.costEstimate?.gymMonthly ?? 40;
    const gymCurrency = gym ? gym.priceCurrency : 'GBP';
    items.push({
      id: `item-gym-${Date.now() + 2}`,
      label: gymIncluded
        ? `Gym (included in ${accom?.name})`
        : gym
          ? gym.name
          : 'Estimated gym membership',
      category: 'gym',
      monthlyAmount: gymIncluded
        ? 0
        : Math.round(convertCurrency(gymRaw, gymCurrency, cur, exchangeRates)),
      currency: cur,
      savedPlaceId: gymIncluded ? accom?.id : gym?.id,
      includedInAccommodation: gymIncluded,
    });

    items.push(
      {
        id: `item-food-${Date.now() + 3}`,
        label: 'Food & dining',
        category: 'food',
        monthlyAmount: Math.max(0, Number(foodMonthly) || 0),
        currency: cur,
      },
      {
        id: `item-groc-${Date.now() + 4}`,
        label: 'Groceries',
        category: 'groceries',
        monthlyAmount: Math.max(0, Number(groceriesMonthly) || 0),
        currency: cur,
      },
      {
        id: `item-trans-${Date.now() + 5}`,
        label: 'Local transport',
        category: 'transport',
        monthlyAmount: Math.max(0, Number(transportMonthly) || 0),
        currency: cur,
      },
      {
        id: `item-util-${Date.now() + 6}`,
        label: 'Mobile data, utilities & laundry',
        category: 'utilities',
        monthlyAmount: Math.max(0, Number(utilitiesAndData) || 0),
        currency: cur,
      },
      {
        id: `item-ins-${Date.now() + 7}`,
        label: 'Insurance & entertainment',
        category: 'insurance',
        monthlyAmount: Math.max(0, Number(insuranceAndOther) || 0),
        currency: cur,
      }
    );

    const newPlan: LifestylePlan = {
      id: `plan-${Date.now()}`,
      name: planName.trim() || `${dest.city} Custom Plan`,
      destinationId: dest.id,
      city: dest.city,
      country: dest.country,
      description: planDesc.trim() || 'Custom lifestyle setup linked to saved places.',
      isPreferred: cityPlans.length === 0,
      items,
      backupAccommodationPlaceId: backupAccomId || undefined,
      backupCoworkingPlaceId: backupCoworkingId || undefined,
      createdAt: now,
      updatedAt: now,
    };

    upsertLifestylePlan(newPlan);
    setFocusedPlanId(newPlan.id);
    setPlanName('');
    setPlanDesc('');
    setShowBuilder(false);
  };

  const handleAssignToMatchingTripStay = (plan: LifestylePlan) => {
    const matchingTrip = trips.find((t) =>
      t.stays.some((s) => s.destinationId === plan.destinationId)
    );
    if (!matchingTrip) {
      setAssignMessage(
        `No trip currently includes ${plan.city}. Add ${plan.city} in the Itineraries tab first.`
      );
      return;
    }
    const stay = matchingTrip.stays.find((s) => s.destinationId === plan.destinationId);
    if (!stay) return;

    const accomId = plan.items.find((i) => i.category === 'accommodation')?.savedPlaceId;
    const cwId = plan.items.find((i) => i.category === 'coworking')?.savedPlaceId;
    const gId = plan.items.find((i) => i.category === 'gym')?.savedPlaceId;

    updateStayInTrip(matchingTrip.id, stay.id, {
      lifestylePlanId: plan.id,
      accommodationPlaceId: accomId ?? stay.accommodationPlaceId,
      coworkingPlaceId: cwId ?? stay.coworkingPlaceId,
      gymPlaceId: gId ?? stay.gymPlaceId,
    });
    setAssignMessage(`Assigned "${plan.name}" to ${plan.city} in "${matchingTrip.name}".`);
  };

  return (
    <div className="space-y-6">
      {/* Header & City Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label htmlFor="lp-dest-select" className="block text-xs font-medium text-slate-500 dark:text-slate-400">
              Destination city
            </label>
            <select
              id="lp-dest-select"
              value={selectedDestId}
              onChange={(e) => {
                setSelectedDestId(e.target.value);
                setAssignMessage('');
              }}
              className="mt-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              {allDestinations.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.city}, {d.country}
                </option>
              ))}
            </select>
          </div>
          <p className="max-w-md text-xs text-slate-500 dark:text-slate-400">
            Combine saved accommodation, coworking, gym, and monthly essentials into comparable city plans. Amenities already included in accommodation are automatically set to £0 to avoid double-counting.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowBuilder((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F1E36] px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-teal-600 dark:hover:bg-teal-500"
        >
          <Plus className="h-4 w-4" />
          {showBuilder ? 'Close Plan Builder' : 'New Lifestyle Plan'}
        </button>
      </div>

      {assignMessage && (
        <div className="flex items-center justify-between rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900 dark:border-teal-900 dark:bg-teal-950/50 dark:text-teal-200">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-teal-600 shrink-0" />
            {assignMessage}
          </span>
          <button
            type="button"
            onClick={() => setAssignMessage('')}
            className="text-xs font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Custom Lifestyle Plan Builder */}
      {showBuilder && (
        <form
          onSubmit={handleCreatePlan}
          className="rounded-2xl border border-teal-200 bg-white p-5 shadow-xs space-y-4 dark:border-teal-900/60 dark:bg-slate-900"
        >
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Create Lifestyle Plan for {dest.city}
          </h3>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Plan name
              </label>
              <input
                type="text"
                required
                value={planName}
                onChange={(e) => setPlanName(e.target.value)}
                placeholder="e.g. Plan C — Quiet Studio + Walkable Gym"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Short description
              </label>
              <input
                type="text"
                value={planDesc}
                onChange={(e) => setPlanDesc(e.target.value)}
                placeholder="e.g. Private apartment near Nimman with 24h coworking"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Primary accommodation
              </label>
              <select
                value={accomPlaceId}
                onChange={(e) => setAccomPlaceId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="">Use destination tier estimate</option>
                {accomOptions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.price ? ` (${formatMoney(p.price, p.priceCurrency)}/${p.pricingFrequency})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Primary coworking space
              </label>
              <select
                value={coworkingPlaceId}
                disabled={coworkingIncluded}
                onChange={(e) => setCoworkingPlaceId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {coworkingIncluded ? (
                  <option value="">Included in accommodation (0 double-count)</option>
                ) : (
                  <>
                    <option value="">Use destination tier estimate</option>
                    {coworkingOptions.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                        {p.price ? ` (${formatMoney(p.price, p.priceCurrency)}/${p.pricingFrequency})` : ''}
                      </option>
                    ))}
                  </>
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Primary gym / fitness
              </label>
              <select
                value={gymPlaceId}
                disabled={gymIncluded}
                onChange={(e) => setGymPlaceId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {gymIncluded ? (
                  <option value="">Included in accommodation (0 double-count)</option>
                ) : (
                  <>
                    <option value="">Use destination tier estimate</option>
                    {gymOptions.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                        {p.price ? ` (${formatMoney(p.price, p.priceCurrency)}/${p.pricingFrequency})` : ''}
                      </option>
                    ))}
                  </>
                )}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Backup accommodation (optional)
              </label>
              <select
                value={backupAccomId}
                onChange={(e) => setBackupAccomId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="">None selected</option>
                {accomOptions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Backup coworking space (optional)
              </label>
              <select
                value={backupCoworkingId}
                onChange={(e) => setBackupCoworkingId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="">None selected</option>
                {coworkingOptions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-400">
                Food ({preferences.preferredCurrency}/mo)
              </label>
              <input
                type="number"
                min={0}
                value={foodMonthly}
                onChange={(e) => setFoodMonthly(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-400">
                Groceries ({preferences.preferredCurrency}/mo)
              </label>
              <input
                type="number"
                min={0}
                value={groceriesMonthly}
                onChange={(e) => setGroceriesMonthly(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-400">
                Transport ({preferences.preferredCurrency}/mo)
              </label>
              <input
                type="number"
                min={0}
                value={transportMonthly}
                onChange={(e) => setTransportMonthly(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-400">
                Data & utilities ({preferences.preferredCurrency}/mo)
              </label>
              <input
                type="number"
                min={0}
                value={utilitiesAndData}
                onChange={(e) => setUtilitiesAndData(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-400">
                Insurance & misc ({preferences.preferredCurrency}/mo)
              </label>
              <input
                type="number"
                min={0}
                value={insuranceAndOther}
                onChange={(e) => setInsuranceAndOther(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowBuilder(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700"
            >
              Save Lifestyle Plan
            </button>
          </div>
        </form>
      )}

      {/* Side-by-Side Lifestyle Plans for the Selected City */}
      {cityPlans.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-700 dark:bg-slate-900">
          <p className="text-sm font-semibold text-slate-900 dark:text-white">
            No lifestyle plans created for {dest.city} yet.
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Click “New Lifestyle Plan” above to combine your saved accommodation, coworking space, gym, and monthly costs.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {cityPlans.map((plan) => {
            const calc = calculateLifestylePlanMonthlyTotal(
              plan,
              preferences.preferredCurrency,
              exchangeRates
            );
            const withinBudget = calc.total <= preferences.monthlyBudget;
            const isFocused = activeFocusedPlan?.id === plan.id;
            const backupAccom = savedPlaces.find((p) => p.id === plan.backupAccommodationPlaceId);
            const backupCw = savedPlaces.find((p) => p.id === plan.backupCoworkingPlaceId);

            return (
              <div
                key={plan.id}
                className={`rounded-2xl border bg-white p-5 transition-all dark:bg-slate-900 ${
                  isFocused
                    ? 'border-teal-500 ring-1 ring-teal-500/30'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        {plan.name}
                      </h3>
                      {plan.isPreferred && <SemanticLabel tone="teal">Preferred</SemanticLabel>}
                      {plan.isDemonstration && <SemanticLabel tone="grey">Demo</SemanticLabel>}
                    </div>
                    {plan.description && (
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {plan.description}
                      </p>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                      {formatMoney(calc.total, calc.currency)}
                      <span className="text-xs font-normal text-slate-500">/mo</span>
                    </p>
                    <SemanticLabel tone={withinBudget ? 'green' : 'amber'}>
                      {withinBudget
                        ? `Under ${formatMoney(preferences.monthlyBudget, preferences.preferredCurrency)} target`
                        : `${formatMoney(calc.total - preferences.monthlyBudget, preferences.preferredCurrency)} over target`}
                    </SemanticLabel>
                  </div>
                </div>

                {/* Anti-double-counting confirmation */}
                {calc.includedSavingsNotes.length > 0 && (
                  <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
                    Double-counting prevented: {calc.includedSavingsNotes.join('; ')}.
                  </div>
                )}

                {/* Itemised Breakdown */}
                <div className="mt-4 divide-y divide-slate-100 text-xs dark:divide-slate-800">
                  {plan.items.map((item) => {
                    const converted = Math.round(
                      convertCurrency(
                        item.monthlyAmount,
                        item.currency,
                        preferences.preferredCurrency,
                        exchangeRates
                      )
                    );
                    return (
                      <div key={item.id} className="flex items-center justify-between py-2">
                        <div>
                          <span className="font-medium text-slate-800 dark:text-slate-200">
                            {item.label}
                          </span>
                          <span className="ml-1.5 text-slate-400 capitalize">
                            ({item.category.replace('_', ' ')})
                          </span>
                        </div>
                        <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                          {item.includedInAccommodation
                            ? 'Included (£0)'
                            : formatMoney(converted, preferences.preferredCurrency)}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {(backupAccom || backupCw) && (
                  <div className="mt-3 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-600 dark:bg-slate-800/70 dark:text-slate-300 space-y-1">
                    {backupAccom && (
                      <p>
                        <strong>Backup accommodation:</strong> {backupAccom.name}
                      </p>
                    )}
                    {backupCw && (
                      <p>
                        <strong>Backup coworking:</strong> {backupCw.name}
                      </p>
                    )}
                  </div>
                )}

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setFocusedPlanId(plan.id)}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                      isFocused
                        ? 'bg-teal-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    Show on Map
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAssignToMatchingTripStay(plan)}
                    className="inline-flex items-center gap-1 rounded-lg border border-teal-600/30 bg-teal-50 px-2.5 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-100 dark:bg-teal-950/40 dark:text-teal-300"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Assign to Trip Stay
                  </button>
                  {!plan.isPreferred && (
                    <button
                      type="button"
                      onClick={() => setPreferredLifestylePlan(plan.id, plan.destinationId)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                    >
                      <Star className="h-3.5 w-3.5" />
                      Set Preferred
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => deleteLifestylePlan(plan.id)}
                    aria-label={`Delete ${plan.name}`}
                    className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Map & Walking Distances for Focused Plan */}
      {activeFocusedPlan && focusedPlanPlaces.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Daily Routine Map: {activeFocusedPlan.name}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Visualising linked accommodation, coworking, gym, and backups with estimated walking times.
              </p>
            </div>
            {planDistances.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {planDistances.map((d) => (
                  <span
                    key={`${d.from}-${d.to}`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-200 tabular-nums"
                  >
                    <Footprints className="h-3.5 w-3.5 text-teal-600" />
                    {d.to}: <strong>{d.walkingMinutes} min walk</strong> ({d.distanceKm} km)
                  </span>
                ))}
              </div>
            )}
          </div>

          <InteractiveMap
            places={focusedPlanPlaces}
            theme={theme}
            selectedPlaceId={
              activeFocusedPlan.items.find((i) => i.category === 'accommodation')?.savedPlaceId
            }
            routePlaceIds={focusedPlanPlaces.map((p) => p.id)}
            heightClass="h-[360px]"
          />
        </div>
      )}
    </div>
  );
};
