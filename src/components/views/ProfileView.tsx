import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  Moon,
  Plug,
  RotateCcw,
  Sun,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import { useNomad } from '../../context/NomadContext';
import type {
  AccommodationType,
  ClimatePreference,
  CurrencyCode,
  DayOfWeek,
  LifestyleInterest,
  UserPreferences,
} from '../../types/nomad';
import { exportPlacesToEnhancedCSV } from '../../utils/googleMapsIntegration';
import { PWAInstallButton } from '../../hooks/usePWA';
import { SemanticLabel } from '../shared/StatusText';
import { CloudSyncSettingsCard } from './CloudSyncSettingsCard';

const DAYS: DayOfWeek[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const INTERESTS: { id: LifestyleInterest; label: string }[] = [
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
const ACCOM_TYPES: { id: AccommodationType; label: string }[] = [
  { id: 'furnished_apartment', label: 'Furnished private apartment' },
  { id: 'coliving', label: 'Coliving space' },
  { id: 'hotel', label: 'Hotel' },
  { id: 'private_hostel', label: 'Private hostel room' },
  { id: 'hostel_dorm', label: 'Hostel dorm' },
];
const TIME_ZONES = [
  'Europe/London',
  'Europe/Dublin',
  'Europe/Berlin',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Australia/Sydney',
  'Asia/Singapore',
];
const CURRENCIES: CurrencyCode[] = ['GBP', 'USD', 'EUR', 'THB', 'VND', 'JPY', 'IDR', 'COP', 'ARS'];

const PLANNED_INTEGRATIONS = [
  {
    name: 'Google Data Portability API (Planned Separately)',
    detail: 'Optional OAuth user-authorised export of Saved Google Maps data without unsupported two-way sync.',
  },
  { name: 'Google Calendar & Outlook', detail: 'Sync itinerary dates, flights, and remote work blocks.' },
  { name: 'Gmail Booking Extraction', detail: 'Optional OAuth parsing for hotel and flight confirmations.' },
  { name: 'Booking.com & Hostelworld APIs', detail: 'Live availability and date-based partner quotes.' },
  { name: 'Live Flight & Weather / AQI Feeds', detail: 'Real-time air quality alerts and fare monitoring.' },
  { name: 'eSIM, Travel Insurance & Notion Sync', detail: 'One-click connectivity, policy links, and note export.' },
];

export const ProfileView: React.FC = () => {
  const {
    state,
    updatePreferences,
    toggleTheme,
    updateExchangeRates,
    resetToDemoData,
    clearAllLocalData,
    importBackupJSON,
    exportBackupJSON,
  } = useNomad();
  const { preferences, exchangeRates, theme, savedPlaces } = state;

  const [draft, setDraft] = useState<UserPreferences>(preferences);
  const [savedNotice, setSavedNotice] = useState('');
  const [dataNotice, setDataNotice] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDraft(preferences);
  }, [preferences]);

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    updatePreferences(draft);
    setSavedNotice('Preferences saved locally to this browser.');
    setTimeout(() => setSavedNotice(''), 4000);
  };

  const toggleDay = (day: DayOfWeek) => {
    setDraft((prev) => ({
      ...prev,
      workingDays: prev.workingDays.includes(day)
        ? prev.workingDays.filter((d) => d !== day)
        : [...prev.workingDays, day],
    }));
  };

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

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportJSON = () => {
    downloadFile(
      exportBackupJSON(),
      `nomadhq-backup-${new Date().toISOString().slice(0, 10)}.json`,
      'application/json'
    );
    setDataNotice('Full local backup exported as JSON.');
  };

  const handleExportCSV = () => {
    downloadFile(
      exportPlacesToEnhancedCSV(savedPlaces, state.collections),
      `nomadhq-saved-places-${new Date().toISOString().slice(0, 10)}.csv`,
      'text/csv'
    );
    setDataNotice(`Exported ${savedPlaces.length} saved places as CSV.`);
  };

  const handleImportJSON = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      importBackupJSON(text);
      setDataNotice('Backup restored successfully.');
    } catch {
      setDataNotice('Could not read backup file. Please choose a valid NomadHQ JSON backup.');
    } finally {
      e.target.value = '';
    }
  };

  const handleRateChange = (code: CurrencyCode, val: string) => {
    const num = Number(val);
    if (Number.isNaN(num) || num <= 0) return;
    updateExchangeRates({
      mode: 'manual',
      lastUpdated: new Date().toISOString().slice(0, 10),
      ratesFromGBP: {
        ...exchangeRates.ratesFromGBP,
        [code]: num,
      },
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Profile & Local-First Settings
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Customise your remote working hours, budget, currency, lifestyle preferences, and local backups.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <PWAInstallButton />
          <button
            type="button"
            onClick={toggleTheme}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-slate-600" />}
            {theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          </button>
        </div>
      </div>

      {/* Optional Cross-Device Cloud Sync (Firebase Auth + Firestore Spark Plan) */}
      <CloudSyncSettingsCard />

      {/* Main Preferences Form */}
      <form
        onSubmit={handleSaveProfile}
        className="rounded-2xl border border-slate-200 bg-white p-6 space-y-6 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4 dark:border-slate-800">
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <User className="h-4 w-4 text-teal-600" />
            Personal & Remote-Work Profile
          </h2>
          <SemanticLabel tone="teal">Stored locally on this device</SemanticLabel>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label htmlFor="prof-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Display name
            </label>
            <input
              id="prof-name"
              type="text"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
          <div>
            <label htmlFor="prof-passport" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Passport nationality (optional — no passport numbers stored)
            </label>
            <input
              id="prof-passport"
              type="text"
              value={draft.passportNationality || ''}
              onChange={(e) => setDraft({ ...draft, passportNationality: e.target.value })}
              placeholder="e.g. United Kingdom"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
          <div>
            <label htmlFor="prof-residence" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Country of residence
            </label>
            <input
              id="prof-residence"
              type="text"
              value={draft.countryOfResidence}
              onChange={(e) => setDraft({ ...draft, countryOfResidence: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div>
            <label htmlFor="prof-tz" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Employer time zone
            </label>
            <select
              id="prof-tz"
              value={draft.employerTimeZone}
              onChange={(e) => setDraft({ ...draft, employerTimeZone: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              {TIME_ZONES.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="prof-start" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Work start
              </label>
              <input
                id="prof-start"
                type="time"
                value={draft.workStartTime}
                onChange={(e) => setDraft({ ...draft, workStartTime: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <div>
              <label htmlFor="prof-end" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Work end
              </label>
              <input
                id="prof-end"
                type="time"
                value={draft.workEndTime}
                onChange={(e) => setDraft({ ...draft, workEndTime: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label htmlFor="prof-max-finish" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Max acceptable local finish time
            </label>
            <input
              id="prof-max-finish"
              type="time"
              value={draft.maxLocalFinishTime}
              onChange={(e) => setDraft({ ...draft, maxLocalFinishTime: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div>
            <label htmlFor="prof-budget" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Monthly budget target ({draft.preferredCurrency})
            </label>
            <input
              id="prof-budget"
              type="number"
              min={200}
              value={draft.monthlyBudget}
              onChange={(e) => setDraft({ ...draft, monthlyBudget: Number(e.target.value) || 0 })}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div>
            <label htmlFor="prof-currency" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Preferred currency
            </label>
            <select
              id="prof-currency"
              value={draft.preferredCurrency}
              onChange={(e) =>
                setDraft({ ...draft, preferredCurrency: e.target.value as CurrencyCode })
              }
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="prof-stay" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Typical length of stay (days)
            </label>
            <input
              id="prof-stay"
              type="number"
              min={7}
              max={365}
              value={draft.typicalStayDays}
              onChange={(e) =>
                setDraft({ ...draft, typicalStayDays: Math.max(7, Number(e.target.value) || 30) })
              }
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div>
            <label htmlFor="prof-net" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Minimum internet speed (Mbps)
            </label>
            <input
              id="prof-net"
              type="number"
              min={10}
              value={draft.minInternetMbps}
              onChange={(e) => setDraft({ ...draft, minInternetMbps: Number(e.target.value) || 50 })}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div>
            <label htmlFor="prof-climate" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Climate preference
            </label>
            <select
              id="prof-climate"
              value={draft.climatePreference}
              onChange={(e) =>
                setDraft({ ...draft, climatePreference: e.target.value as ClimatePreference })
              }
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <option value="warm_temperate">Warm temperate</option>
              <option value="tropical">Tropical</option>
              <option value="mild_mountain">Mild mountain</option>
              <option value="four_seasons">Four seasons</option>
              <option value="any">Any climate</option>
            </select>
          </div>

          <div>
            <label htmlFor="prof-safety" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Safety threshold
            </label>
            <select
              id="prof-safety"
              value={draft.safetyPreference}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  safetyPreference: e.target.value as UserPreferences['safetyPreference'],
                })
              }
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <option value="strict">Strict (High safety preferred)</option>
              <option value="standard">Standard</option>
              <option value="adventurous">Adventurous (Still flags high risk)</option>
            </select>
          </div>
        </div>

        {/* Working Days & Coworking Toggles */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
              Working days
            </span>
            <div className="flex flex-wrap gap-1.5">
              {DAYS.map((day) => {
                const active = draft.workingDays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => toggleDay(day)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                      active
                        ? 'bg-[#0F1E36] text-white dark:bg-teal-600'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-2">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.requiresCoworking}
                onChange={(e) => setDraft({ ...draft, requiresCoworking: e.target.checked })}
                className="rounded border-slate-300 text-teal-600"
              />
              Requires coworking space
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.requiresCallBooths}
                onChange={(e) => setDraft({ ...draft, requiresCallBooths: e.target.checked })}
                className="rounded border-slate-300 text-teal-600"
              />
              Requires private call booths
            </label>
          </div>
        </div>

        {/* Accommodation & Lifestyle Interests */}
        <div className="space-y-3">
          <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            Preferred accommodation types
          </span>
          <div className="flex flex-wrap gap-2">
            {ACCOM_TYPES.map((opt) => {
              const active = draft.preferredAccommodations.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => toggleAccom(opt.id)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                    active
                      ? 'border-teal-600 bg-teal-50 text-teal-800 dark:bg-teal-950/50 dark:text-teal-300'
                      : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-3">
          <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            Lifestyle interests
          </span>
          <div className="flex flex-wrap gap-2">
            {INTERESTS.map((opt) => {
              const active = draft.interests.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => toggleInterest(opt.id)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                    active
                      ? 'border-teal-600 bg-teal-50 text-teal-800 dark:bg-teal-950/50 dark:text-teal-300'
                      : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
          {savedNotice ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4" />
              {savedNotice}
            </span>
          ) : (
            <span className="text-xs text-slate-400">
              Changes apply immediately to destination match scores, budgets, and working hours.
            </span>
          )}
          <button
            type="submit"
            className="rounded-lg bg-[#0F1E36] px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-teal-600 dark:hover:bg-teal-500"
          >
            Save Preferences
          </button>
        </div>
      </form>

      {/* Exchange Rates & Local Data Management */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Exchange Rates (1 GBP =)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Edit any rate below to switch from Demonstration rates to Manual rates.
              </p>
            </div>
            <SemanticLabel tone={exchangeRates.mode === 'manual' ? 'teal' : 'amber'}>
              {exchangeRates.mode === 'manual' ? 'Manual' : 'Demonstration'}
            </SemanticLabel>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {(['USD', 'EUR', 'THB', 'VND', 'JPY', 'IDR', 'COP', 'ARS'] as CurrencyCode[]).map(
              (code) => (
                <div key={code}>
                  <label className="block text-[11px] font-medium text-slate-500">{code}</label>
                  <input
                    type="number"
                    step="any"
                    value={exchangeRates.ratesFromGBP[code]}
                    onChange={(e) => handleRateChange(code, e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              )
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-teal-600" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Local-First Data & Backups
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            All trips, saved places, lifestyle plans, and preferences live privately in your browser’s local storage with zero cloud account required.
          </p>

          {dataNotice && (
            <p className="rounded-lg bg-teal-50 px-3 py-2 text-xs font-medium text-teal-800 dark:bg-teal-950/40 dark:text-teal-300">
              {dataNotice}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleExportJSON}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5 text-teal-600" />
              Export Full JSON Backup
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
            >
              <Upload className="h-3.5 w-3.5 text-teal-600" />
              Restore JSON Backup
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleImportJSON}
              className="hidden"
            />
            <button
              type="button"
              onClick={handleExportCSV}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5" />
              Export Places CSV
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                resetToDemoData();
                setDataNotice('Restored editable UK demonstration dataset.');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset to UK Demo Data
            </button>

            {!confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-red-900 dark:text-red-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete All Local Data
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    clearAllLocalData();
                    setConfirmClear(false);
                    setDataNotice('All local saved data cleared.');
                  }}
                  className="rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-700"
                >
                  Confirm Delete Everything
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="text-xs text-slate-500 underline"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Planned Future Integrations */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Plug className="h-4 w-4 text-teal-600" />
            Planned Future Integrations
          </h2>
          <SemanticLabel tone="grey">Architecture-ready · Optional</SemanticLabel>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {PLANNED_INTEGRATIONS.map((item) => (
            <div
              key={item.name}
              className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40"
            >
              <p className="text-xs font-bold text-slate-900 dark:text-white">{item.name}</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{item.detail}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
