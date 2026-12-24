import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  ExternalLink,
  Link2,
  MapPin,
  ShieldAlert,
  X,
} from 'lucide-react';
import { AddResearch, ResearchList } from './ResearchPanel';
import { useNomad } from '../../context/NomadContext';
import type { Destination } from '../../types/nomad';
import { convertWorkingHours } from '../../utils/timezoneEngine';
import { convertCurrency, formatMoney } from '../../utils/budgetEngine';
import { evaluateDestinationMatch } from '../../utils/destinationScoring';
import { ACCOMMODATION_PROVIDERS } from '../../services/accommodationProviders';
import {
  climateTone,
  DestinationVisual,
  PLACE_CATEGORY_META,
  ratingTone,
  remoteWorkPermissionMeta,
  safetyTone,
  SemanticLabel,
} from '../shared/StatusText';

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

type ProfileTab =
  | 'overview'
  | 'working'
  | 'weather'
  | 'cost'
  | 'accommodation'
  | 'immigration'
  | 'safety'
  | 'neighbourhoods'
  | 'saved'
  | 'lifestyle';

interface DestinationProfileModalProps {
  destination: Destination | null;
  onClose: () => void;
  onQuickSaveInCity: (city: string, country: string) => void;
  onOpenCountry: (country: string) => void;
}

export const DestinationProfileModal: React.FC<DestinationProfileModalProps> = ({
  destination,
  onClose,
  onQuickSaveInCity,
  onOpenCountry,
}) => {
  const { state, toggleSaveDestination, setDestinationNote } = useNomad();
  const [tab, setTab] = useState<ProfileTab>('overview');
  const [sampleDate, setSampleDate] = useState('2026-01-15');

  const match = useMemo(() => {
    if (!destination) return null;
    const m = Number(sampleDate.split('-')[1]) || 1;
    return evaluateDestinationMatch(destination, state.preferences, state.exchangeRates, m);
  }, [destination, state.preferences, state.exchangeRates, sampleDate]);

  const workGMT = useMemo(() => {
    if (!destination) return null;
    return convertWorkingHours({
      employerTimeZone: state.preferences.employerTimeZone,
      destinationTimeZone: destination.timeZone,
      workStart: state.preferences.workStartTime,
      workEnd: state.preferences.workEndTime,
      dateISO: sampleDate,
      maxLocalFinishTime: state.preferences.maxLocalFinishTime,
    });
  }, [destination, state.preferences, sampleDate]);

  const workSummer = useMemo(() => {
    if (!destination) return null;
    return convertWorkingHours({
      employerTimeZone: state.preferences.employerTimeZone,
      destinationTimeZone: destination.timeZone,
      workStart: state.preferences.workStartTime,
      workEnd: state.preferences.workEndTime,
      dateISO: '2026-07-15',
      maxLocalFinishTime: state.preferences.maxLocalFinishTime,
    });
  }, [destination, state.preferences]);

  if (!destination || !match || !workGMT || !workSummer) return null;

  const isSaved = state.savedDestinationIds.includes(destination.id);
  const research = state.researchItems.filter((r) => r.destinationId === destination.id);
  const cityPlaces = state.savedPlaces.filter(
    (p) =>
      p.destinationId === destination.id ||
      p.city.toLowerCase() === destination.city.toLowerCase()
  );

  const tabs: { id: ProfileTab; label: string }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'working', label: 'Working remotely' },
    { id: 'weather', label: 'Weather' },
    { id: 'cost', label: 'Cost of living' },
    { id: 'accommodation', label: 'Accommodation' },
    { id: 'immigration', label: 'Immigration' },
    { id: 'safety', label: 'Safety' },
    { id: 'neighbourhoods', label: 'Neighbourhoods' },
    { id: 'saved', label: `Saved places (${cityPlaces.length})` },
    { id: 'lifestyle', label: 'Lifestyle' },
  ];

  const rwMeta = remoteWorkPermissionMeta(destination.immigration.remoteWorkingPermission);
  const safeMeta = safetyTone(destination.touristSafety);
  const netMeta = ratingTone(destination.internetReliability);
  const cwMeta = ratingTone(destination.coworkingAvailability);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="dest-profile-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-3 sm:p-6 backdrop-blur-xs overflow-y-auto"
    >
      <div className="my-4 flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#0F172A]">
        {/* Header with photo/visual */}
        <div className="relative">
          <DestinationVisual destination={destination} className="h-44 sm:h-52" />
          <div className="absolute right-3 top-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => toggleSaveDestination(destination.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold shadow-sm transition-colors ${
                isSaved
                  ? 'bg-teal-600 text-white hover:bg-teal-700'
                  : 'bg-white/95 text-slate-900 hover:bg-white'
              }`}
            >
              <Bookmark className="h-3.5 w-3.5" />
              {isSaved ? 'Saved destination' : 'Save destination'}
            </button>
            <button
              type="button"
              onClick={() => onQuickSaveInCity(destination.city, destination.country)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F1E36]/90 px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0F1E36]"
            >
              <Link2 className="h-3.5 w-3.5" />
              Quick Save Place
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={`Close ${destination.city} profile`}
              className="rounded-lg bg-white/90 p-1.5 text-slate-800 hover:bg-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <h2 id="dest-profile-title" className="sr-only">
            {destination.city}, {destination.country}
          </h2>
        </div>

        {/* Status strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900/70">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenCountry(destination.country)}
              className="font-semibold text-teal-700 underline dark:text-teal-400"
            >
              All of {destination.country}
            </button>
            <SemanticLabel tone={destination.dataStatus === 'demonstration' ? 'teal' : 'grey'}>
              {destination.dataStatus === 'demonstration' ? 'Demonstration data' : 'Awaiting research'}
            </SemanticLabel>
            <SemanticLabel tone={rwMeta.tone}>Remote work: {rwMeta.label}</SemanticLabel>
            <SemanticLabel tone={safeMeta.tone}>{safeMeta.label}</SemanticLabel>
            <SemanticLabel tone={netMeta.tone}>Internet: {netMeta.label}</SemanticLabel>
          </div>
          <div className="flex items-center gap-2 font-mono tabular-nums text-slate-700 dark:text-slate-300">
            <span>Local shift: {workGMT.localStart}–{workGMT.localEnd}</span>
            <span>·</span>
            <span>Match: {match.score !== null ? `${match.score}/100` : 'Unknown'}</span>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 overflow-x-auto border-b border-slate-200 px-4 py-2 dark:border-slate-800">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                tab === t.id
                  ? 'bg-[#0F1E36] text-white dark:bg-teal-600'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Tab content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {match.warnings.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
              <p className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                Key advisories ({match.cappedByRisk ? 'Match score capped pending resolution' : 'Review before booking'})
              </p>
              <ul className="mt-1.5 list-disc pl-5 space-y-0.5">
                {match.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {tab === 'overview' && (
            <div className="space-y-5">
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                {destination.summary}
              </p>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 border-y border-slate-200 py-4 dark:border-slate-800">
                <div>
                  <p className="text-xs text-slate-500">Population</p>
                  <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">
                    {destination.population || 'Unknown'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Currency</p>
                  <p className="mt-0.5 font-mono text-sm font-semibold text-slate-900 dark:text-white">
                    {destination.localCurrency}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Languages</p>
                  <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">
                    {destination.languages.join(', ')}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Time zone</p>
                  <p className="mt-0.5 font-mono text-sm font-semibold text-slate-900 dark:text-white">
                    {destination.timeZone}
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-900 dark:text-white">
                  Personal research notes (saved locally)
                  <textarea
                    rows={3}
                    value={destination.personalNotes || ''}
                    onChange={(e) => setDestinationNote(destination.id, e.target.value)}
                    placeholder={`Add your personal observations, neighbourhood tips, or visa reminders for ${destination.city}…`}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white p-3 text-sm font-normal text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </label>
              </div>

              <div className="space-y-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Research ({research.length})</h3>
                <AddResearch country={destination.country} destinationId={destination.id} />
                <ResearchList items={research} />
              </div>
            </div>
          )}

          {tab === 'working' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900/60">
                <div>
                  <p className="text-xs text-slate-500">Converted working hours on {sampleDate}</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                    {workGMT.localStart}–{workGMT.localEnd}
                    {workGMT.crossesMidnight ? ' (+1 day)' : ''}
                  </p>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                    {workGMT.compatibilityNote}
                  </p>
                </div>
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Test date (DST check)
                  <input
                    type="date"
                    value={sampleDate}
                    onChange={(e) => setSampleDate(e.target.value)}
                    className="mt-1 block rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                  <p className="text-xs text-slate-500">Selected date ({workGMT.employerDSTActive ? 'Employer DST' : 'Employer Standard'})</p>
                  <p className="mt-1 font-mono text-base font-bold text-slate-900 dark:text-white">
                    {workGMT.localStart}–{workGMT.localEnd} ({workGMT.destinationOffsetLabel})
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                  <p className="text-xs text-slate-500">Mid-July comparison ({workSummer.employerDSTActive ? 'Employer BST/DST' : 'Standard'})</p>
                  <p className="mt-1 font-mono text-base font-bold text-slate-900 dark:text-white">
                    {workSummer.localStart}–{workSummer.localEnd} ({workSummer.destinationOffsetLabel})
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 text-xs">
                <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                  <p className="text-slate-500">Internet</p>
                  <p className="mt-1 font-semibold text-slate-900 dark:text-white">
                    {netMeta.label}{destination.typicalDownloadMbps ? ` (~${destination.typicalDownloadMbps} Mbps)` : ''}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                  <p className="text-slate-500">Coworking</p>
                  <p className="mt-1 font-semibold text-slate-900 dark:text-white">{cwMeta.label}</p>
                </div>
                <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                  <p className="text-slate-500">Electricity</p>
                  <p className="mt-1 font-semibold text-slate-900 dark:text-white">{ratingTone(destination.electricityReliability).label}</p>
                </div>
                <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                  <p className="text-slate-500">Mobile networks</p>
                  <p className="mt-1 font-semibold text-slate-900 dark:text-white">{ratingTone(destination.mobileNetworkQuality).label}</p>
                </div>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                <strong>Backup workspaces:</strong> {destination.backupWorkspaceNotes}
              </p>
            </div>
          )}

          {tab === 'weather' && (
            <div className="space-y-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Historical seasonal climate patterns (kept strictly separate from live weather forecasts).
              </p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {destination.monthlyClimate.map((entry) => {
                  const meta = climateTone(entry.status);
                  return (
                    <div
                      key={entry.month}
                      className="rounded-xl border border-slate-200 p-3 dark:border-slate-800"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold text-slate-900 dark:text-white">
                          {MONTH_NAMES[entry.month - 1]}
                        </span>
                        <SemanticLabel tone={meta.tone}>{meta.label}</SemanticLabel>
                      </div>
                      <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {entry.reason}
                      </p>
                      {(entry.avgHighC !== undefined || entry.hazards.length > 0) && (
                        <p className="mt-1.5 font-mono text-[11px] text-slate-500 tabular-nums">
                          {entry.avgHighC !== undefined ? `${entry.avgLowC}–${entry.avgHighC}°C · ${entry.rainfallMm}mm rain` : ''}
                          {entry.hazards.length > 0 ? ` · ${entry.hazards.join(', ')}` : ''}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'cost' && (
            <div className="space-y-4">
              {!destination.costEstimate ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
                  Cost-of-living figures for {destination.city} are marked as <strong>Unknown / awaiting research</strong>. No estimates have been invented.
                </div>
              ) : (
                <>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Demonstration monthly estimates converted to {state.preferences.preferredCurrency} using {state.exchangeRates.mode} exchange rates (verified {destination.costEstimate.verifiedDate || 'unverified'}).
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-sm">
                    {[
                      ['Accommodation (Budget)', destination.costEstimate.accommodationBudget],
                      ['Accommodation (Comfortable)', destination.costEstimate.accommodationComfortable],
                      ['Accommodation (Higher comfort)', destination.costEstimate.accommodationHigher],
                      ['Food & dining', destination.costEstimate.foodMonthly],
                      ['Groceries', destination.costEstimate.groceriesMonthly],
                      ['Coworking membership', destination.costEstimate.coworkingMonthly],
                      ['Gym membership', destination.costEstimate.gymMonthly],
                      ['Local transport', destination.costEstimate.localTransportMonthly],
                      ['Mobile data / eSIM', destination.costEstimate.mobileDataMonthly],
                      ['Utilities & laundry', destination.costEstimate.utilitiesMonthly + destination.costEstimate.laundryMonthly],
                      ['Entertainment', destination.costEstimate.entertainmentMonthly],
                      ['Travel insurance', destination.costEstimate.insuranceMonthly],
                    ].map(([label, amount]) => {
                      const val = Math.round(
                        convertCurrency(
                          amount as number,
                          destination.costEstimate!.currency,
                          state.preferences.preferredCurrency,
                          state.exchangeRates
                        )
                      );
                      return (
                        <div
                          key={label as string}
                          className="flex items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 dark:border-slate-800"
                        >
                          <span className="text-slate-700 dark:text-slate-300">{label}</span>
                          <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                            {formatMoney(val, state.preferences.preferredCurrency)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {tab === 'accommodation' && (
            <div className="space-y-4">
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                {destination.accommodationSummary}
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {ACCOMMODATION_PROVIDERS.map((provider) => (
                  <div
                    key={provider.id}
                    className="rounded-xl border border-slate-200 p-4 dark:border-slate-800"
                  >
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">{provider.name}</p>
                      <a
                        href={provider.buildSearchUrl({ city: destination.city, country: destination.country })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline dark:text-teal-400"
                      >
                        Search externally
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                      {provider.statusNote}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'immigration' && (
            <div className="space-y-4 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <SemanticLabel tone={rwMeta.tone}>Remote work: {rwMeta.label}</SemanticLabel>
                <SemanticLabel tone="grey">Confidence: {destination.immigration.confidence}</SemanticLabel>
                {destination.immigration.lastVerifiedDate && (
                  <span className="text-xs text-slate-500">
                    Last checked: {destination.immigration.lastVerifiedDate}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                  <p className="font-semibold text-slate-900 dark:text-white">1. Permission to enter</p>
                  <p className="mt-1 text-slate-600 dark:text-slate-300">{destination.immigration.permissionToEnter}</p>
                  <p className="mt-1 text-slate-500">{destination.immigration.touristVisaNotes}</p>
                </div>
                <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                  <p className="font-semibold text-slate-900 dark:text-white">2. Permission to work remotely</p>
                  <p className="mt-1 text-slate-600 dark:text-slate-300">
                    Status: <strong>{rwMeta.label}</strong>
                    {destination.immigration.digitalNomadVisaName
                      ? ` · ${destination.immigration.digitalNomadVisaName}`
                      : ''}
                  </p>
                  {destination.immigration.incomeRequirement && (
                    <p className="mt-1 text-slate-500">Income: {destination.immigration.incomeRequirement}</p>
                  )}
                  {destination.immigration.savingsRequirement && (
                    <p className="mt-0.5 text-slate-500">Savings: {destination.immigration.savingsRequirement}</p>
                  )}
                </div>
                <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                  <p className="font-semibold text-slate-900 dark:text-white">3. Local employment</p>
                  <p className="mt-1 text-slate-600 dark:text-slate-300">
                    {destination.immigration.localEmploymentAllowed === 'no'
                      ? 'Not permitted without a local work permit.'
                      : 'Unknown — verify local labour regulations.'}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                  <p className="font-semibold text-slate-900 dark:text-white">4. Tax residency &amp; 5. Employer approval</p>
                  <p className="mt-1 text-slate-600 dark:text-slate-300">{destination.immigration.taxResidencyNote}</p>
                  <p className="mt-1 text-slate-500">{destination.immigration.employerApprovalNote}</p>
                </div>
              </div>

              {destination.immigration.officialSourceUrl && (
                <a
                  href={destination.immigration.officialSourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:underline dark:text-teal-400"
                >
                  Official source: {destination.immigration.officialSourceLabel || destination.immigration.officialSourceUrl}
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
              <p className="text-[11px] text-slate-500">
                Informational planning notes only — not legal or immigration advice. Always verify with the relevant embassy or immigration authority.
              </p>
            </div>
          )}

          {tab === 'safety' && (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-amber-600" />
                <SemanticLabel tone={safeMeta.tone}>{safeMeta.label}</SemanticLabel>
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">{destination.safetyNotes}</p>
              {destination.safetyWarnings.length > 0 && (
                <ul className="list-disc pl-5 text-xs text-slate-700 dark:text-slate-300 space-y-1">
                  {destination.safetyWarnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              )}
              <div className="rounded-xl border border-slate-200 p-4 text-xs dark:border-slate-800">
                <p className="font-semibold text-slate-900 dark:text-white">Healthcare considerations</p>
                <p className="mt-1 text-slate-600 dark:text-slate-300">{destination.healthcareNotes}</p>
              </div>
            </div>
          )}

          {tab === 'neighbourhoods' && (
            <div className="space-y-3">
              {destination.neighbourhoods.length === 0 ? (
                <p className="text-sm text-slate-500">Neighbourhood profiles awaiting research for {destination.city}.</p>
              ) : (
                destination.neighbourhoods.map((n) => (
                  <div key={n.id} className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">{n.name}</h3>
                      {n.typicalMonthlyRentGBP && (
                        <span className="font-mono text-xs text-slate-600 dark:text-slate-300">
                          Typical monthly rent: {n.typicalMonthlyRentGBP}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{n.vibe}</p>
                    <p className="mt-2 text-xs text-slate-500">
                      Remote work: <strong>{ratingTone(n.remoteWorkSuitability).label}</strong> · Walkability:{' '}
                      <strong>{ratingTone(n.walkability).label}</strong> · {n.highlights.join(' · ')}
                    </p>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'saved' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs text-slate-500">
                  {cityPlaces.length} saved place{cityPlaces.length === 1 ? '' : 's'} in {destination.city}
                </p>
                <button
                  type="button"
                  onClick={() => onQuickSaveInCity(destination.city, destination.country)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  Save a place in {destination.city}
                </button>
              </div>
              {cityPlaces.length === 0 ? (
                <p className="text-sm text-slate-500">No saved places in {destination.city} yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {cityPlaces.map((p) => (
                    <div key={p.id} className="flex items-center justify-between p-3 text-xs">
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">{p.name}</p>
                        <p className="text-slate-500">
                          {PLACE_CATEGORY_META[p.category].label}
                          {p.neighbourhood ? ` · ${p.neighbourhood}` : ''} · {p.status}
                        </p>
                      </div>
                      <span className="font-mono font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                        {p.price ? `${formatMoney(p.price, p.priceCurrency)}/${p.pricingFrequency}` : 'Price unknown'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'lifestyle' && (
            <div className="space-y-3 text-sm text-slate-700 dark:text-slate-300">
              <p className="leading-relaxed">{destination.lifestyleSummary}</p>
              <div className="flex flex-wrap gap-3 text-xs text-slate-500">
                <span className="flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5 text-teal-600" />
                  Beaches: <strong>{destination.hasBeaches ? 'Yes' : 'No'}</strong>
                </span>
                <span>·</span>
                <span>Mountains: <strong>{destination.hasMountains ? 'Yes' : 'No'}</strong></span>
                <span>·</span>
                <span>Public transport: <strong>{ratingTone(destination.publicTransport).label}</strong></span>
                <span>·</span>
                <span>Nomad community: <strong>{ratingTone(destination.nomadCommunity).label}</strong></span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
