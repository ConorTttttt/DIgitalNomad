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
      <div className="we-card flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label
              htmlFor="lp-dest-select"
              className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]"
            >
              Destination city
            </label>
            <select
              id="lp-dest-select"
              value={selectedDestId}
              onChange={(e) => {
                setSelectedDestId(e.target.value);
                setAssignMessage('');
              }}
              className="we-input mt-1 px-3 py-2 text-sm font-medium"
            >
              {allDestinations.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.city}, {d.country}
                </option>
              ))}
            </select>
          </div>
          <p className="max-w-md text-xs text-[#57534E] dark:text-[#A8A29E] leading-relaxed">
            Combine saved accommodation, coworking, gym, and monthly essentials into comparable city plans. Amenities already included in accommodation are automatically set to £0 to avoid double-counting.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowBuilder((v) => !v)}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-sm ${
            showBuilder ? 'we-btn-secondary' : 'we-btn-primary'
          }`}
        >
          <Plus className="h-4 w-4" strokeWidth={1.5} />
          {showBuilder ? 'Close Plan Builder' : 'New Lifestyle Plan'}
        </button>
      </div>

      {assignMessage && (
        <div className="flex items-center justify-between rounded-2xl border border-[#2F5D50]/25 bg-[#2F5D50]/10 px-4 py-3 text-sm text-[#2F5D50] dark:border-[#52947E]/30 dark:bg-[#52947E]/15 dark:text-[#52947E]">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.5} />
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
          className="we-card border-[#2F5D50]/35 dark:border-[#52947E]/40 p-5 space-y-4"
        >
          <h3 className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F2EB]">
            Create Lifestyle Plan for {dest.city}
          </h3>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
                Plan name
              </label>
              <input
                type="text"
                required
                value={planName}
                onChange={(e) => setPlanName(e.target.value)}
                placeholder="e.g. Plan C — Quiet Studio + Walkable Gym"
                className="we-input mt-1 w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
                Short description
              </label>
              <input
                type="text"
                value={planDesc}
                onChange={(e) => setPlanDesc(e.target.value)}
                placeholder="e.g. Private apartment near Nimman with 24h coworking"
                className="we-input mt-1 w-full px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
                Primary accommodation
              </label>
              <select
                value={accomPlaceId}
                onChange={(e) => setAccomPlaceId(e.target.value)}
                className="we-input mt-1 w-full px-3 py-2 text-sm"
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
              <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
                Primary coworking space
              </label>
              <select
                value={coworkingPlaceId}
                disabled={coworkingIncluded}
                onChange={(e) => setCoworkingPlaceId(e.target.value)}
                className="we-input mt-1 w-full px-3 py-2 text-sm disabled:opacity-60"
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
              <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
                Primary gym / fitness
              </label>
              <select
                value={gymPlaceId}
                disabled={gymIncluded}
                onChange={(e) => setGymPlaceId(e.target.value)}
                className="we-input mt-1 w-full px-3 py-2 text-sm disabled:opacity-60"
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
              <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
                Backup accommodation (optional)
              </label>
              <select
                value={backupAccomId}
                onChange={(e) => setBackupAccomId(e.target.value)}
                className="we-input mt-1 w-full px-3 py-2 text-sm"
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
              <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
                Backup coworking space (optional)
              </label>
              <select
                value={backupCoworkingId}
                onChange={(e) => setBackupCoworkingId(e.target.value)}
                className="we-input mt-1 w-full px-3 py-2 text-sm"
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
              <label className="block text-xs text-[#57534E] dark:text-[#A8A29E]">
                Food ({preferences.preferredCurrency}/mo)
              </label>
              <input
                type="number"
                min={0}
                value={foodMonthly}
                onChange={(e) => setFoodMonthly(e.target.value)}
                className="we-input mt-1 w-full px-2.5 py-1.5 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-[#57534E] dark:text-[#A8A29E]">
                Groceries ({preferences.preferredCurrency}/mo)
              </label>
              <input
                type="number"
                min={0}
                value={groceriesMonthly}
                onChange={(e) => setGroceriesMonthly(e.target.value)}
                className="we-input mt-1 w-full px-2.5 py-1.5 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-[#57534E] dark:text-[#A8A29E]">
                Transport ({preferences.preferredCurrency}/mo)
              </label>
              <input
                type="number"
                min={0}
                value={transportMonthly}
                onChange={(e) => setTransportMonthly(e.target.value)}
                className="we-input mt-1 w-full px-2.5 py-1.5 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-[#57534E] dark:text-[#A8A29E]">
                Data &amp; utilities ({preferences.preferredCurrency}/mo)
              </label>
              <input
                type="number"
                min={0}
                value={utilitiesAndData}
                onChange={(e) => setUtilitiesAndData(e.target.value)}
                className="we-input mt-1 w-full px-2.5 py-1.5 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-[#57534E] dark:text-[#A8A29E]">
                Insurance &amp; misc ({preferences.preferredCurrency}/mo)
              </label>
              <input
                type="number"
                min={0}
                value={insuranceAndOther}
                onChange={(e) => setInsuranceAndOther(e.target.value)}
                className="we-input mt-1 w-full px-2.5 py-1.5 text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowBuilder(false)}
              className="we-btn-secondary px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button type="submit" className="we-btn-primary px-4 py-2 text-sm">
              Save Lifestyle Plan
            </button>
          </div>
        </form>
      )}

      {/* Side-by-Side Lifestyle Plans for the Selected City */}
      {cityPlans.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#E2DDD5] bg-white p-8 text-center dark:border-[#332F2A] dark:bg-[#201E1B]">
          <p className="font-display text-sm font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
            No lifestyle plans created for {dest.city} yet.
          </p>
          <p className="mt-1 text-xs text-[#57534E] dark:text-[#A8A29E]">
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
            const budgetPct =
              preferences.monthlyBudget > 0
                ? Math.min(100, Math.round((calc.total / preferences.monthlyBudget) * 100))
                : 0;
            const isFocused = activeFocusedPlan?.id === plan.id;
            const backupAccom = savedPlaces.find((p) => p.id === plan.backupAccommodationPlaceId);
            const backupCw = savedPlaces.find((p) => p.id === plan.backupCoworkingPlaceId);

            return (
              <div
                key={plan.id}
                className={`we-card p-5 transition-all duration-150 ${
                  isFocused
                    ? 'border-[#2F5D50] ring-1 ring-[#2F5D50]/25 dark:border-[#52947E] dark:ring-[#52947E]/30'
                    : ''
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F2EB]">
                        {plan.name}
                      </h3>
                      {plan.isPreferred && <SemanticLabel tone="teal">Preferred</SemanticLabel>}
                      {plan.isDemonstration && <SemanticLabel tone="amber">Demonstration</SemanticLabel>}
                    </div>
                    {plan.description && (
                      <p className="mt-1 text-xs text-[#57534E] dark:text-[#A8A29E]">
                        {plan.description}
                      </p>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xl font-bold font-mono tabular-nums text-[#1C1917] dark:text-[#F5F2EB]">
                      {formatMoney(calc.total, calc.currency)}
                      <span className="text-xs font-sans font-normal text-[#57534E] dark:text-[#A8A29E]">
                        /mo
                      </span>
                    </p>
                    <SemanticLabel tone={withinBudget ? 'green' : 'red'}>
                      {withinBudget
                        ? `Under ${formatMoney(preferences.monthlyBudget, preferences.preferredCurrency)} target`
                        : `${formatMoney(calc.total - preferences.monthlyBudget, preferences.preferredCurrency)} over target`}
                    </SemanticLabel>
                  </div>
                </div>

                {/* 4px Budget Fit Tracker */}
                {preferences.monthlyBudget > 0 && (
                  <div className="mt-3 we-progress-track">
                    <div
                      style={{ width: `${budgetPct}%` }}
                      className={`we-progress-fill ${
                        withinBudget
                          ? 'bg-[#2F5D50] dark:bg-[#52947E]'
                          : 'bg-[#B91C1C] dark:bg-[#EF4444]'
                      }`}
                    />
                  </div>
                )}

                {/* Anti-double-counting confirmation */}
                {calc.includedSavingsNotes.length > 0 && (
                  <div className="mt-3 rounded-xl border border-[#2F5D50]/25 bg-[#2F5D50]/10 px-3 py-2 text-xs text-[#2F5D50] dark:border-[#52947E]/30 dark:bg-[#52947E]/15 dark:text-[#52947E]">
                    Double-counting prevented: {calc.includedSavingsNotes.join('; ')}.
                  </div>
                )}

                {/* Itemised Breakdown */}
                <div className="mt-4 divide-y divide-[#E2DDD5] text-xs dark:divide-[#332F2A]">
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
                      <div key={item.id} className="flex items-center justify-between py-2 gap-2">
                        <div>
                          <span className="font-medium text-[#1C1917] dark:text-[#F5F2EB]">
                            {item.label}
                          </span>
                          <span className="ml-1.5 text-[#57534E] dark:text-[#A8A29E] capitalize">
                            ({item.category.replace('_', ' ')})
                          </span>
                        </div>
                        <span className="font-semibold font-mono tabular-nums text-[#1C1917] dark:text-[#F5F2EB] shrink-0">
                          {item.includedInAccommodation
                            ? 'Included (£0)'
                            : formatMoney(converted, preferences.preferredCurrency)}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {(backupAccom || backupCw) && (
                  <div className="mt-3 we-subsurface p-3 text-xs text-[#57534E] dark:text-[#A8A29E] space-y-1">
                    {backupAccom && (
                      <p>
                        <strong className="text-[#1C1917] dark:text-[#F5F2EB]">
                          Backup accommodation:
                        </strong>{' '}
                        {backupAccom.name}
                      </p>
                    )}
                    {backupCw && (
                      <p>
                        <strong className="text-[#1C1917] dark:text-[#F5F2EB]">
                          Backup coworking:
                        </strong>{' '}
                        {backupCw.name}
                      </p>
                    )}
                  </div>
                )}

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#E2DDD5] pt-3 dark:border-[#332F2A]">
                  <button
                    type="button"
                    onClick={() => setFocusedPlanId(plan.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium ${
                      isFocused ? 'we-chip-sage font-semibold' : 'we-chip-neutral'
                    }`}
                  >
                    <MapPin className="h-3.5 w-3.5" strokeWidth={1.5} />
                    Show on Map
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAssignToMatchingTripStay(plan)}
                    className="we-chip-sage inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
                  >
                    <Check className="h-3.5 w-3.5" strokeWidth={1.5} />
                    Assign to Trip Stay
                  </button>
                  {!plan.isPreferred && (
                    <button
                      type="button"
                      onClick={() => setPreferredLifestylePlan(plan.id, plan.destinationId)}
                      className="we-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                    >
                      <Star className="h-3.5 w-3.5" strokeWidth={1.5} />
                      Set Preferred
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => deleteLifestylePlan(plan.id)}
                    aria-label={`Delete ${plan.name}`}
                    className="ml-auto inline-flex items-center gap-1 rounded-[10px] px-2 py-1.5 text-xs font-medium text-[#B91C1C] hover:bg-[#B91C1C]/10 transition-colors duration-150 dark:text-[#EF4444] dark:hover:bg-[#EF4444]/15"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Map & Walking Distances for Focused Plan */}
      {activeFocusedPlan && focusedPlanPlaces.length > 0 && (
        <div className="we-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F2EB]">
                Daily Routine Map: {activeFocusedPlan.name}
              </h3>
              <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
                Visualising linked accommodation, coworking, gym, and backups with estimated walking times.
              </p>
            </div>
            {planDistances.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {planDistances.map((d) => (
                  <span
                    key={`${d.from}-${d.to}`}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#EFECE6] px-3 py-1 text-xs text-[#1C1917] dark:bg-[#2A2723] dark:text-[#F5F2EB]"
                  >
                    <Footprints
                      className="h-3.5 w-3.5 text-[#2F5D50] dark:text-[#52947E]"
                      strokeWidth={1.5}
                    />
                    {d.to}:{' '}
                    <strong className="font-mono tabular-nums">{d.walkingMinutes} min walk</strong>{' '}
                    <span className="font-mono tabular-nums text-[#57534E] dark:text-[#A8A29E]">
                      ({d.distanceKm} km)
                    </span>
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
