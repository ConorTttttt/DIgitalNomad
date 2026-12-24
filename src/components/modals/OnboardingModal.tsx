import React, { useState } from 'react';
import { ArrowRight, Check, Compass, Globe2 } from 'lucide-react';
import { useNomad } from '../../context/NomadContext';
import type { AccommodationType, CurrencyCode, LifestyleInterest } from '../../types/nomad';

const ALL_INTERESTS: { id: LifestyleInterest; label: string }[] = [
  { id: 'beaches', label: 'Beaches' },
  { id: 'surfing', label: 'Surfing' },
  { id: 'hiking', label: 'Hiking' },
  { id: 'fitness', label: 'Fitness' },
  { id: 'nightlife', label: 'Nightlife' },
  { id: 'culture', label: 'Culture' },
  { id: 'nature', label: 'Nature' },
  { id: 'food', label: 'Food' },
  { id: 'socialising', label: 'Socialising' },
  { id: 'city_living', label: 'City living' },
];

const ACCOM_OPTIONS: { id: AccommodationType; label: string }[] = [
  { id: 'furnished_apartment', label: 'Furnished private apartment' },
  { id: 'coliving', label: 'Coliving space' },
  { id: 'hotel', label: 'Hotel' },
  { id: 'private_hostel', label: 'Private hostel room' },
  { id: 'hostel_dorm', label: 'Hostel dorm' },
];

export const OnboardingModal: React.FC = () => {
  const { state, updatePreferences } = useNomad();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [draft, setDraft] = useState(state.preferences);

  if (state.preferences.onboardingCompleted) return null;

  const toggleInterest = (id: LifestyleInterest) => {
    setDraft((prev) => ({
      ...prev,
      interests: prev.interests.includes(id)
        ? prev.interests.filter((x) => x !== id)
        : [...prev.interests, id],
    }));
  };

  const toggleAccom = (id: AccommodationType) => {
    setDraft((prev) => ({
      ...prev,
      preferredAccommodations: prev.preferredAccommodations.includes(id)
        ? prev.preferredAccommodations.filter((x) => x !== id)
        : [...prev.preferredAccommodations, id],
    }));
  };

  const handleFinish = () => {
    updatePreferences({ ...draft, onboardingCompleted: true });
  };

  const handleUseDemoProfile = () => {
    updatePreferences({ onboardingCompleted: true });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs overflow-y-auto"
    >
      <div className="my-8 w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-[#0F172A]">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0F1E36] text-teal-400">
              <Compass className="h-5 w-5" />
            </div>
            <div>
              <h2 id="onboarding-title" className="text-lg font-bold text-slate-900 dark:text-white">
                Welcome to NomadHQ
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Local-first setup · All preferences stay on your device and can be updated anytime.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleUseDemoProfile}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            Use UK Demo Profile
          </button>
        </div>

        {/* Step indicator */}
        <div className="mt-5 flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
          {[1, 2, 3].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setStep(n as 1 | 2 | 3)}
              className={`flex-1 rounded-md py-1.5 text-center transition-colors ${
                step === n
                  ? 'bg-[#0F1E36] text-white dark:bg-teal-600'
                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {n === 1 ? '1. Work & Time Zone' : n === 2 ? '2. Budget & Stays' : '3. Lifestyle'}
            </button>
          ))}
        </div>

        {step === 1 && (
          <div className="mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Your name
                <input
                  type="text"
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Passport nationality (optional)
                <input
                  type="text"
                  value={draft.passportNationality || ''}
                  onChange={(e) => setDraft({ ...draft, passportNationality: e.target.value })}
                  placeholder="e.g. United Kingdom"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Employer time zone (IANA)
                <select
                  value={draft.employerTimeZone}
                  onChange={(e) => setDraft({ ...draft, employerTimeZone: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  <option value="Europe/London">Europe/London (UK GMT/BST)</option>
                  <option value="Europe/Dublin">Europe/Dublin</option>
                  <option value="Europe/Berlin">Europe/Berlin (CET/CEST)</option>
                  <option value="America/New_York">America/New_York (ET)</option>
                  <option value="America/Los_Angeles">America/Los_Angeles (PT)</option>
                  <option value="Australia/Sydney">Australia/Sydney (AET)</option>
                </select>
              </label>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Max acceptable local finish time
                <input
                  type="time"
                  value={draft.maxLocalFinishTime}
                  onChange={(e) => setDraft({ ...draft, maxLocalFinishTime: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Employer work start
                <input
                  type="time"
                  value={draft.workStartTime}
                  onChange={(e) => setDraft({ ...draft, workStartTime: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Employer work finish
                <input
                  type="time"
                  value={draft.workEndTime}
                  onChange={(e) => setDraft({ ...draft, workEndTime: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </label>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Passport numbers and identity documents are never required or stored in NomadHQ.
            </p>
          </div>
        )}

        {step === 2 && (
          <div className="mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Monthly budget (optional)
                <input
                  type="number"
                  min={300}
                  step={50}
                  value={draft.monthlyBudget}
                  onChange={(e) => setDraft({ ...draft, monthlyBudget: Number(e.target.value) || 0 })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Preferred currency
                <select
                  value={draft.preferredCurrency}
                  onChange={(e) => setDraft({ ...draft, preferredCurrency: e.target.value as CurrencyCode })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  <option value="GBP">GBP (£)</option>
                  <option value="USD">USD ($)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="THB">THB (฿)</option>
                </select>
              </label>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Typical stay (days)
                <input
                  type="number"
                  min={7}
                  max={180}
                  value={draft.typicalStayDays}
                  onChange={(e) => setDraft({ ...draft, typicalStayDays: Number(e.target.value) || 30 })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </label>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
                Preferred accommodation types
              </span>
              <div className="flex flex-wrap gap-2">
                {ACCOM_OPTIONS.map((opt) => {
                  const active = draft.preferredAccommodations.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => toggleAccom(opt.id)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                        active
                          ? 'border-teal-600 bg-teal-600/10 text-teal-800 dark:text-teal-300'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Minimum internet speed (Mbps)
                <input
                  type="number"
                  min={10}
                  step={10}
                  value={draft.minInternetMbps}
                  onChange={(e) => setDraft({ ...draft, minInternetMbps: Number(e.target.value) || 50 })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </label>
              <label className="flex items-center gap-2.5 self-end rounded-lg border border-slate-200 px-3 py-2.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={draft.requiresCoworking}
                  onChange={(e) => setDraft({ ...draft, requiresCoworking: e.target.checked })}
                  className="h-4 w-4 rounded accent-teal-600"
                />
                Require coworking access / call booths
              </label>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="mt-5 space-y-4">
            <div>
              <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
                Lifestyle & travel interests
              </span>
              <div className="flex flex-wrap gap-2">
                {ALL_INTERESTS.map((item) => {
                  const active = draft.interests.includes(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => toggleInterest(item.id)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                        active
                          ? 'border-teal-600 bg-teal-600/10 text-teal-800 dark:text-teal-300'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
              <p className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Globe2 className="h-3.5 w-3.5 text-teal-600" />
                Local-First Demonstration Workspace
              </p>
              <p className="mt-1 leading-relaxed">
                Preloaded with editable UK demonstration data (Chiang Mai apartments, coworking, gyms, Plan A/B lifestyle plans, and a winter itinerary) stored directly in your browser.
              </p>
            </div>
          </div>
        )}

        <div className="mt-6 flex items-center justify-between border-t border-slate-200 pt-4 dark:border-slate-800">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => setStep((step - 1) as 1 | 2 | 3)}
              className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Back
            </button>
          ) : (
            <span className="text-xs text-slate-400">Step {step} of 3</span>
          )}

          {step < 3 ? (
            <button
              type="button"
              onClick={() => setStep((step + 1) as 1 | 2 | 3)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F1E36] px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-teal-600 dark:hover:bg-teal-500"
            >
              Continue
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleFinish}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-700"
            >
              <Check className="h-4 w-4" />
              Save &amp; Open NomadHQ
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
