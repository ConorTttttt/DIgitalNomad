import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Download,
  Moon,
  Plug,
  RefreshCw,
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
import {
  CORE_EXCHANGE_CURRENCIES,
  formatExchangeRatesUpdatedCaption,
  getExchangeRateSource,
} from '../../services/exchangeRatesService';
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
    cloudSync,
    updatePreferences,
    toggleTheme,
    updateExchangeRates,
    refreshExchangeRates,
    exchangeRatesLoading,
    exchangeRatesError,
    resetToDemoData,
    clearAllLocalData,
    importBackupJSON,
    exportBackupJSON,
  } = useNomad();
  const { preferences, exchangeRates, theme, savedPlaces } = state;
  const exchangeRateSource = getExchangeRateSource(exchangeRates);
  const exchangeRatesCaption = formatExchangeRatesUpdatedCaption(
    exchangeRates,
    cloudSync.isOnline
  );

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
    const nowIso = new Date().toISOString();
    updateExchangeRates({
      mode: 'manual',
      exchangeRateSource: 'manual',
      exchangeRatesUpdatedAt: nowIso,
      lastUpdated: nowIso.slice(0, 10),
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
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#1C1917] dark:text-[#F5F2EB]">
            Profile & Local-First Settings
          </h1>
          <p className="mt-1 text-sm text-[#57534E] dark:text-[#A8A29E]">
            Customise your remote working hours, budget, currency, lifestyle preferences, and local backups.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <PWAInstallButton />
          <button
            type="button"
            onClick={toggleTheme}
            className="we-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4 text-[#F59E0B]" strokeWidth={1.5} />
            ) : (
              <Moon className="h-4 w-4 text-[#57534E]" strokeWidth={1.5} />
            )}
            {theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          </button>
        </div>
      </div>

      {/* Optional Cross-Device Cloud Sync (Firebase Auth + Firestore Spark Plan) */}
      <CloudSyncSettingsCard />

      {/* Main Preferences Form */}
      <form onSubmit={handleSaveProfile} className="we-card p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2DDD5] pb-4 dark:border-[#332F2A]">
          <h2 className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F2EB] flex items-center gap-2">
            <User className="h-4 w-4 text-[#2F5D50] dark:text-[#52947E]" strokeWidth={1.5} />
            Personal & Remote-Work Profile
          </h2>
          <SemanticLabel tone="teal">Stored locally on this device</SemanticLabel>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label htmlFor="prof-name" className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
              Display name
            </label>
            <input
              id="prof-name"
              type="text"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              className="we-input mt-1.5 w-full px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="prof-passport" className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
              Passport nationality (optional — no numbers stored)
            </label>
            <input
              id="prof-passport"
              type="text"
              value={draft.passportNationality || ''}
              onChange={(e) => setDraft({ ...draft, passportNationality: e.target.value })}
              placeholder="e.g. United Kingdom"
              className="we-input mt-1.5 w-full px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="prof-residence" className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
              Country of residence
            </label>
            <input
              id="prof-residence"
              type="text"
              value={draft.countryOfResidence}
              onChange={(e) => setDraft({ ...draft, countryOfResidence: e.target.value })}
              className="we-input mt-1.5 w-full px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="prof-tz" className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
              Employer time zone
            </label>
            <select
              id="prof-tz"
              value={draft.employerTimeZone}
              onChange={(e) => setDraft({ ...draft, employerTimeZone: e.target.value })}
              className="we-input mt-1.5 w-full px-3 py-2 text-sm"
            >
              {TIME_ZONES.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="prof-start" className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
                Work start
              </label>
              <input
                id="prof-start"
                type="time"
                value={draft.workStartTime}
                onChange={(e) => setDraft({ ...draft, workStartTime: e.target.value })}
                className="we-input mt-1.5 w-full px-2.5 py-2 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="prof-end" className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
                Work end
              </label>
              <input
                id="prof-end"
                type="time"
                value={draft.workEndTime}
                onChange={(e) => setDraft({ ...draft, workEndTime: e.target.value })}
                className="we-input mt-1.5 w-full px-2.5 py-2 text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          <div>
            <label htmlFor="prof-max-finish" className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
              Max acceptable local finish time
            </label>
            <input
              id="prof-max-finish"
              type="time"
              value={draft.maxLocalFinishTime}
              onChange={(e) => setDraft({ ...draft, maxLocalFinishTime: e.target.value })}
              className="we-input mt-1.5 w-full px-3 py-2 text-sm font-mono tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="prof-budget" className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
              Monthly budget target ({draft.preferredCurrency})
            </label>
            <input
              id="prof-budget"
              type="number"
              min={200}
              value={draft.monthlyBudget}
              onChange={(e) => setDraft({ ...draft, monthlyBudget: Number(e.target.value) || 0 })}
              className="we-input mt-1.5 w-full px-3 py-2 text-sm font-mono tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="prof-currency" className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
              Preferred currency
            </label>
            <select
              id="prof-currency"
              value={draft.preferredCurrency}
              onChange={(e) =>
                setDraft({ ...draft, preferredCurrency: e.target.value as CurrencyCode })
              }
              className="we-input mt-1.5 w-full px-3 py-2 text-sm"
            >
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="prof-stay" className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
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
              className="we-input mt-1.5 w-full px-3 py-2 text-sm font-mono tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="prof-net" className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
              Minimum internet speed (Mbps)
            </label>
            <input
              id="prof-net"
              type="number"
              min={10}
              value={draft.minInternetMbps}
              onChange={(e) => setDraft({ ...draft, minInternetMbps: Number(e.target.value) || 50 })}
              className="we-input mt-1.5 w-full px-3 py-2 text-sm font-mono tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="prof-climate" className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
              Climate preference
            </label>
            <select
              id="prof-climate"
              value={draft.climatePreference}
              onChange={(e) =>
                setDraft({ ...draft, climatePreference: e.target.value as ClimatePreference })
              }
              className="we-input mt-1.5 w-full px-3 py-2 text-sm"
            >
              <option value="warm_temperate">Warm temperate</option>
              <option value="tropical">Tropical</option>
              <option value="mild_mountain">Mild mountain</option>
              <option value="four_seasons">Four seasons</option>
              <option value="any">Any climate</option>
            </select>
          </div>

          <div>
            <label htmlFor="prof-safety" className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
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
              className="we-input mt-1.5 w-full px-3 py-2 text-sm"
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
            <span className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E] mb-2">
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
                    className={`px-3.5 py-1.5 text-xs font-semibold ${
                      active ? 'we-chip-sage' : 'we-chip-neutral'
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5 pt-2">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#1C1917] dark:text-[#F5F2EB] cursor-pointer">
              <input
                type="checkbox"
                checked={draft.requiresCoworking}
                onChange={(e) => setDraft({ ...draft, requiresCoworking: e.target.checked })}
                className="h-4 w-4 rounded accent-[#2F5D50] dark:accent-[#52947E]"
              />
              Requires coworking space
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#1C1917] dark:text-[#F5F2EB] cursor-pointer">
              <input
                type="checkbox"
                checked={draft.requiresCallBooths}
                onChange={(e) => setDraft({ ...draft, requiresCallBooths: e.target.checked })}
                className="h-4 w-4 rounded accent-[#2F5D50] dark:accent-[#52947E]"
              />
              Requires private call booths
            </label>
          </div>
        </div>

        {/* Accommodation & Lifestyle Interests */}
        <div className="space-y-2.5">
          <span className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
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
                  className={`px-3.5 py-1.5 text-xs font-medium ${
                    active ? 'we-chip-sage font-semibold' : 'we-chip-neutral'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2.5">
          <span className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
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
                  className={`px-3.5 py-1.5 text-xs font-medium ${
                    active ? 'we-chip-sage font-semibold' : 'we-chip-neutral'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2DDD5] pt-4 dark:border-[#332F2A]">
          {savedNotice ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2F5D50] dark:text-[#52947E]">
              <CheckCircle2 className="h-4 w-4" strokeWidth={1.5} />
              {savedNotice}
            </span>
          ) : (
            <span className="text-xs text-[#57534E] dark:text-[#A8A29E]">
              Changes apply immediately to destination match scores, budgets, and working hours.
            </span>
          )}
          <button type="submit" className="we-btn-primary px-5 py-2.5 text-sm">
            Save Preferences
          </button>
        </div>
      </form>

      {/* Exchange Rates & Local Data Management */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="we-card p-5 space-y-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F2EB]">
                  Exchange Rates (1 GBP =)
                </h2>
                <SemanticLabel
                  tone={
                    exchangeRateSource === 'live'
                      ? 'teal'
                      : exchangeRateSource === 'manual'
                        ? 'grey'
                        : 'amber'
                  }
                >
                  {exchangeRateSource === 'live'
                    ? 'Live Rates'
                    : exchangeRateSource === 'manual'
                      ? 'Manual'
                      : 'Demonstration'}
                </SemanticLabel>
              </div>
              <button
                type="button"
                onClick={() => void refreshExchangeRates()}
                disabled={exchangeRatesLoading}
                className="we-btn-secondary inline-flex shrink-0 items-center gap-1.5 px-3 py-1.5 text-xs font-medium disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 text-[#2F5D50] dark:text-[#52947E] ${
                    exchangeRatesLoading ? 'animate-spin' : ''
                  }`}
                  strokeWidth={1.5}
                />
                {exchangeRatesLoading ? 'Refreshing…' : 'Refresh Live Rates'}
              </button>
            </div>
            <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
              {exchangeRatesCaption}. Edit any rate below to set manual overrides.
            </p>
          </div>

          {exchangeRatesError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[10px] border border-[#B45309]/25 bg-[#B45309]/10 px-3 py-2 text-xs text-[#B45309] dark:border-[#F59E0B]/30 dark:bg-[#F59E0B]/15 dark:text-[#F59E0B]"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
              <span>{exchangeRatesError}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {CORE_EXCHANGE_CURRENCIES.map((code) => (
              <div key={code}>
                <label
                  htmlFor={`fx-rate-${code}`}
                  className="block font-mono text-[11px] font-medium text-[#57534E] dark:text-[#A8A29E]"
                >
                  {code}
                </label>
                <input
                  id={`fx-rate-${code}`}
                  type="number"
                  step="any"
                  value={exchangeRates.ratesFromGBP[code]}
                  onChange={(e) => handleRateChange(code, e.target.value)}
                  className="we-input mt-1 w-full px-2.5 py-1.5 text-xs font-mono tabular-nums"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="we-card p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-[#2F5D50] dark:text-[#52947E]" strokeWidth={1.5} />
            <h2 className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F2EB]">
              Local-First Data & Backups
            </h2>
          </div>
          <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
            All trips, saved places, lifestyle plans, and preferences live privately in your browser’s local storage with zero cloud account required.
          </p>

          {dataNotice && (
            <p className="rounded-[10px] border border-[#2F5D50]/25 bg-[#2F5D50]/10 px-3 py-2 text-xs font-medium text-[#2F5D50] dark:border-[#52947E]/30 dark:bg-[#52947E]/15 dark:text-[#52947E]">
              {dataNotice}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleExportJSON}
              className="we-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold"
            >
              <Download className="h-3.5 w-3.5 text-[#2F5D50] dark:text-[#52947E]" strokeWidth={1.5} />
              Export Full JSON Backup
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="we-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold"
            >
              <Upload className="h-3.5 w-3.5 text-[#2F5D50] dark:text-[#52947E]" strokeWidth={1.5} />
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
              className="we-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold"
            >
              <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
              Export Places CSV
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-[#E2DDD5] pt-3 dark:border-[#332F2A]">
            <button
              type="button"
              onClick={() => {
                resetToDemoData();
                setDataNotice('Restored editable UK demonstration dataset.');
              }}
              className="we-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs"
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
              Reset to UK Demo Data
            </button>

            {!confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#B91C1C]/30 bg-[#B91C1C]/8 px-3 py-2 text-xs font-medium text-[#B91C1C] hover:bg-[#B91C1C]/15 dark:border-[#EF4444]/35 dark:bg-[#EF4444]/10 dark:text-[#EF4444] dark:hover:bg-[#EF4444]/20 transition-colors duration-150 ease-out"
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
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
                  className="rounded-[10px] bg-[#B91C1C] px-3 py-2 text-xs font-semibold text-white hover:bg-[#991B1B] dark:bg-[#EF4444] dark:hover:bg-[#DC2626] transition-colors duration-150 ease-out"
                >
                  Confirm Delete Everything
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="text-xs text-[#57534E] dark:text-[#A8A29E] underline"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Planned Future Integrations */}
      <div className="we-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
          <h2 className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F2EB] flex items-center gap-2">
            <Plug className="h-4 w-4 text-[#2F5D50] dark:text-[#52947E]" strokeWidth={1.5} />
            Planned Future Integrations
          </h2>
          <SemanticLabel tone="grey">Architecture-ready · Optional</SemanticLabel>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {PLANNED_INTEGRATIONS.map((item) => (
            <div
              key={item.name}
              className="rounded-[12px] bg-[#EFECE6]/70 p-3.5 dark:bg-[#2A2723]/70 border border-[#E2DDD5]/60 dark:border-[#332F2A]"
            >
              <p className="text-xs font-semibold text-[#1C1917] dark:text-[#F5F2EB]">{item.name}</p>
              <p className="mt-1 text-xs text-[#57534E] dark:text-[#A8A29E]">{item.detail}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
