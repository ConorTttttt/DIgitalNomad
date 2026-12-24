import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  CalendarPlus,
  ExternalLink,
  Link2,
  MapPin,
  ShieldAlert,
  X,
} from 'lucide-react';
import { CityMapPanel } from './CityMapPanel';
import { PlanStayModal } from '../modals/PlanStayModal';
import { ClimateTable } from '../shared/ClimateTable';
import { AddResearch, ResearchList } from './ResearchPanel';
import { useNomad } from '../../context/NomadContext';
import type { Destination } from '../../types/nomad';
import { convertWorkingHours } from '../../utils/timezoneEngine';
import { convertCurrency, formatMoney } from '../../utils/budgetEngine';
import { evaluateDestinationMatch } from '../../utils/destinationScoring';
import { DestinationWeatherCard } from '../shared/WeatherDisplay';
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
  | 'map'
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
  const [planning, setPlanning] = useState(false);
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
    { id: 'map', label: 'City map' },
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#161513]/70 p-3 sm:p-6 backdrop-blur-xs overflow-y-auto"
    >
      <div className="we-card my-4 flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden shadow-2xl">
        {/* Header with Immersive Overlay photo */}
        <div className="relative">
          <DestinationVisual
            destination={destination}
            className="h-48 sm:h-56"
            matchScore={match.score}
            cappedByRisk={match.cappedByRisk}
            topLeftBadge={
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleSaveDestination(destination.id)}
                  className={`inline-flex items-center gap-1.5 rounded-[10px] px-3 py-1.5 text-xs font-semibold shadow-sm backdrop-blur-md transition-colors duration-150 ease-out ${
                    isSaved
                      ? 'bg-[#2F5D50] text-white hover:bg-[#264c41]'
                      : 'bg-[#FFFFFF]/90 text-[#1C1917] hover:bg-[#FFFFFF]'
                  }`}
                >
                  <Bookmark className="h-3.5 w-3.5" strokeWidth={1.5} />
                  {isSaved ? 'Saved destination' : 'Save destination'}
                </button>
                <button
                  type="button"
                  onClick={() => onQuickSaveInCity(destination.city, destination.country)}
                  className="we-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs shadow-sm"
                >
                  <Link2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Quick Save Place
                </button>
                <button
                  type="button"
                  onClick={() => setPlanning(true)}
                  className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#FFFFFF]/90 px-3 py-1.5 text-xs font-semibold text-[#1C1917] shadow-sm hover:bg-[#FFFFFF]"
                >
                  <CalendarPlus className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Plan a stay
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={`Close ${destination.city} profile`}
                  className="rounded-[10px] bg-[#FFFFFF]/90 p-1.5 text-[#1C1917] hover:bg-[#FFFFFF] transition-colors duration-150 ease-out"
                >
                  <X className="h-4 w-4" strokeWidth={1.5} />
                </button>
              </div>
            }
          />
          <h2 id="dest-profile-title" className="sr-only">
            {destination.city}, {destination.country}
          </h2>
        </div>

        {/* Status strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2DDD5] bg-[#EFECE6]/55 px-5 py-2.5 text-xs dark:border-[#332F2A] dark:bg-[#2A2723]/55">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenCountry(destination.country)}
              className="font-semibold text-[#2F5D50] underline dark:text-[#52947E]"
            >
              All of {destination.country}
            </button>
            <SemanticLabel tone={destination.dataStatus === 'demonstration' ? 'amber' : 'grey'}>
              {destination.dataStatus === 'demonstration' ? 'Demonstration data' : 'Awaiting research'}
            </SemanticLabel>
            <SemanticLabel tone={rwMeta.tone}>Remote work: {rwMeta.label}</SemanticLabel>
            <SemanticLabel tone={safeMeta.tone}>{safeMeta.label}</SemanticLabel>
            <SemanticLabel tone={netMeta.tone}>Internet: {netMeta.label}</SemanticLabel>
          </div>
          <div className="flex items-center gap-2 font-mono tabular-nums text-[#1C1917] dark:text-[#F5F2EB]">
            <span>Local shift: {workGMT.localStart}–{workGMT.localEnd}</span>
            <span className="text-[#57534E] dark:text-[#A8A29E]">·</span>
            <span className="font-semibold text-[#2F5D50] dark:text-[#52947E]">
              Match: {match.score !== null ? `${match.score}/100` : 'Unknown'}
            </span>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex shrink-0 gap-1.5 overflow-x-auto border-b border-[#E2DDD5] px-4 py-2.5 dark:border-[#332F2A]">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                tab === t.id ? 'we-chip-sage font-semibold' : 'we-chip-neutral'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Tab content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {match.warnings.length > 0 && (
            <div className="rounded-[12px] border border-[#B45309]/30 bg-[#B45309]/10 p-3.5 text-xs text-[#B45309] dark:border-[#F59E0B]/35 dark:bg-[#F59E0B]/15 dark:text-[#F59E0B]">
              <p className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                Key advisories ({match.cappedByRisk ? 'Match score capped pending resolution' : 'Review before booking'})
              </p>
              <ul className="mt-1.5 list-disc pl-5 space-y-0.5 text-[#1C1917] dark:text-[#F5F2EB]">
                {match.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {(tab === 'overview' || tab === 'weather') && (
            <DestinationWeatherCard key={destination.id} destination={destination} />
          )}

          {tab === 'overview' && (
            <div className="space-y-5">
              <p className="text-sm text-[#57534E] dark:text-[#A8A29E] leading-relaxed">
                {destination.summary}
              </p>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 border-y border-[#E2DDD5] py-4 dark:border-[#332F2A]">
                <div>
                  <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">Population</p>
                  <p className="mt-0.5 font-mono text-sm font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
                    {destination.population || 'Unknown'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">Currency</p>
                  <p className="mt-0.5 font-mono text-sm font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
                    {destination.localCurrency}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">Languages</p>
                  <p className="mt-0.5 text-sm font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
                    {destination.languages.join(', ')}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">Time zone</p>
                  <p className="mt-0.5 font-mono text-sm font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
                    {destination.timeZone}
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
                  Personal research notes (saved locally)
                  <textarea
                    rows={3}
                    value={destination.personalNotes || ''}
                    onChange={(e) => setDestinationNote(destination.id, e.target.value)}
                    placeholder={`Add your personal observations, neighbourhood tips, or visa reminders for ${destination.city}…`}
                    className="we-input mt-1.5 w-full p-3 text-sm font-normal"
                  />
                </label>
              </div>

              <div className="space-y-3">
                <h3 className="text-sm font-bold text-[#1C1917] dark:text-[#F5F2EB]">Research ({research.length})</h3>
                <AddResearch country={destination.country} destinationId={destination.id} />
                <ResearchList items={research} />
              </div>
            </div>
          )}

          {tab === 'working' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[#E2DDD5] bg-[#EFECE6]/60 p-4 dark:border-[#332F2A] dark:bg-[#2A2723]/60">
                <div>
                  <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">Converted working hours on {sampleDate}</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-[#1C1917] dark:text-[#F5F2EB] tabular-nums">
                    {workGMT.localStart}–{workGMT.localEnd}
                    {workGMT.crossesMidnight ? ' (+1 day)' : ''}
                  </p>
                  <p className="mt-1 text-xs text-[#57534E] dark:text-[#A8A29E]">
                    {workGMT.compatibilityNote}
                  </p>
                </div>
                <label className="text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
                  Test date (DST check)
                  <input
                    type="date"
                    value={sampleDate}
                    onChange={(e) => setSampleDate(e.target.value)}
                    className="we-input mt-1 block px-3 py-1.5 text-sm font-mono tabular-nums"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-[12px] border border-[#E2DDD5] p-4 dark:border-[#332F2A]">
                  <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
                    Selected date ({workGMT.employerDSTActive ? 'Employer DST' : 'Employer Standard'})
                  </p>
                  <p className="mt-1 font-mono text-base font-bold text-[#1C1917] dark:text-[#F5F2EB] tabular-nums">
                    {workGMT.localStart}–{workGMT.localEnd} ({workGMT.destinationOffsetLabel})
                  </p>
                </div>
                <div className="rounded-[12px] border border-[#E2DDD5] p-4 dark:border-[#332F2A]">
                  <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
                    Mid-July comparison ({workSummer.employerDSTActive ? 'Employer BST/DST' : 'Standard'})
                  </p>
                  <p className="mt-1 font-mono text-base font-bold text-[#1C1917] dark:text-[#F5F2EB] tabular-nums">
                    {workSummer.localStart}–{workSummer.localEnd} ({workSummer.destinationOffsetLabel})
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 text-xs">
                <div className="rounded-[12px] border border-[#E2DDD5] p-3 dark:border-[#332F2A]">
                  <p className="text-[#57534E] dark:text-[#A8A29E]">Internet</p>
                  <p className="mt-1 font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
                    {netMeta.label}
                    {destination.typicalDownloadMbps ? (
                      <span className="font-mono"> (~{destination.typicalDownloadMbps} Mbps)</span>
                    ) : (
                      ''
                    )}
                  </p>
                </div>
                <div className="rounded-[12px] border border-[#E2DDD5] p-3 dark:border-[#332F2A]">
                  <p className="text-[#57534E] dark:text-[#A8A29E]">Coworking</p>
                  <p className="mt-1 font-semibold text-[#1C1917] dark:text-[#F5F2EB]">{cwMeta.label}</p>
                </div>
                <div className="rounded-[12px] border border-[#E2DDD5] p-3 dark:border-[#332F2A]">
                  <p className="text-[#57534E] dark:text-[#A8A29E]">Electricity</p>
                  <p className="mt-1 font-semibold text-[#1C1917] dark:text-[#F5F2EB]">{ratingTone(destination.electricityReliability).label}</p>
                </div>
                <div className="rounded-[12px] border border-[#E2DDD5] p-3 dark:border-[#332F2A]">
                  <p className="text-[#57534E] dark:text-[#A8A29E]">Mobile networks</p>
                  <p className="mt-1 font-semibold text-[#1C1917] dark:text-[#F5F2EB]">{ratingTone(destination.mobileNetworkQuality).label}</p>
                </div>
              </div>
              <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
                <strong className="text-[#1C1917] dark:text-[#F5F2EB]">Backup workspaces:</strong> {destination.backupWorkspaceNotes}
              </p>
            </div>
          )}

          {tab === 'weather' && (
            <div className="space-y-4">
              <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
                Historical seasonal climate patterns (kept strictly separate from live weather forecasts).
              </p>
              <ClimateTable city={destination} />
              <h3 className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F2EB]">Seasonal notes</h3>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {destination.monthlyClimate.map((entry) => {
                  const meta = climateTone(entry.status);
                  return (
                    <div
                      key={entry.month}
                      className="rounded-[12px] border border-[#E2DDD5] p-3 dark:border-[#332F2A]"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-display text-sm font-bold text-[#1C1917] dark:text-[#F5F2EB]">
                          {MONTH_NAMES[entry.month - 1]}
                        </span>
                        <SemanticLabel tone={meta.tone}>{meta.label}</SemanticLabel>
                      </div>
                      <p className="mt-1.5 text-xs text-[#57534E] dark:text-[#A8A29E] leading-relaxed">
                        {entry.reason}
                      </p>
                      {(entry.avgHighC !== undefined || entry.hazards.length > 0) && (
                        <p className="mt-1.5 font-mono text-[11px] text-[#57534E] dark:text-[#A8A29E] tabular-nums">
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
                <div className="rounded-[12px] border border-[#E2DDD5] bg-[#EFECE6]/60 p-5 text-sm text-[#57534E] dark:border-[#332F2A] dark:bg-[#2A2723]/60 dark:text-[#A8A29E]">
                  Cost-of-living figures for {destination.city} are marked as <strong className="text-[#1C1917] dark:text-[#F5F2EB]">Unknown / awaiting research</strong>. No estimates have been invented.
                </div>
              ) : (
                <>
                  <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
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
                          className="flex items-center justify-between rounded-[10px] border border-[#E2DDD5] px-3.5 py-2.5 dark:border-[#332F2A]"
                        >
                          <span className="text-[#57534E] dark:text-[#A8A29E]">{label}</span>
                          <span className="font-mono font-semibold text-[#1C1917] dark:text-[#F5F2EB] tabular-nums">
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
              <p className="text-sm text-[#57534E] dark:text-[#A8A29E] leading-relaxed">
                {destination.accommodationSummary}
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {ACCOMMODATION_PROVIDERS.map((provider) => (
                  <div
                    key={provider.id}
                    className="rounded-[12px] border border-[#E2DDD5] p-4 dark:border-[#332F2A]"
                  >
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-semibold text-[#1C1917] dark:text-[#F5F2EB]">{provider.name}</p>
                      <a
                        href={provider.buildSearchUrl({ city: destination.city, country: destination.country })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#2F5D50] hover:underline dark:text-[#52947E]"
                      >
                        Search externally
                        <ExternalLink className="h-3 w-3" strokeWidth={1.5} />
                      </a>
                    </div>
                    <p className="mt-1.5 text-xs text-[#57534E] dark:text-[#A8A29E]">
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
                  <span className="font-mono text-xs text-[#57534E] dark:text-[#A8A29E]">
                    Last checked: {destination.immigration.lastVerifiedDate}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                <div className="rounded-[12px] border border-[#E2DDD5] p-3.5 dark:border-[#332F2A]">
                  <p className="font-semibold text-[#1C1917] dark:text-[#F5F2EB]">1. Permission to enter</p>
                  <p className="mt-1 text-[#57534E] dark:text-[#A8A29E]">{destination.immigration.permissionToEnter}</p>
                  <p className="mt-1 text-[#57534E] dark:text-[#A8A29E]">{destination.immigration.touristVisaNotes}</p>
                </div>
                <div className="rounded-[12px] border border-[#E2DDD5] p-3.5 dark:border-[#332F2A]">
                  <p className="font-semibold text-[#1C1917] dark:text-[#F5F2EB]">2. Permission to work remotely</p>
                  <p className="mt-1 text-[#57534E] dark:text-[#A8A29E]">
                    Status: <strong className="text-[#1C1917] dark:text-[#F5F2EB]">{rwMeta.label}</strong>
                    {destination.immigration.digitalNomadVisaName
                      ? ` · ${destination.immigration.digitalNomadVisaName}`
                      : ''}
                  </p>
                  {destination.immigration.incomeRequirement && (
                    <p className="mt-1 text-[#57534E] dark:text-[#A8A29E]">Income: {destination.immigration.incomeRequirement}</p>
                  )}
                  {destination.immigration.savingsRequirement && (
                    <p className="mt-0.5 text-[#57534E] dark:text-[#A8A29E]">Savings: {destination.immigration.savingsRequirement}</p>
                  )}
                </div>
                <div className="rounded-[12px] border border-[#E2DDD5] p-3.5 dark:border-[#332F2A]">
                  <p className="font-semibold text-[#1C1917] dark:text-[#F5F2EB]">3. Local employment</p>
                  <p className="mt-1 text-[#57534E] dark:text-[#A8A29E]">
                    {destination.immigration.localEmploymentAllowed === 'no'
                      ? 'Not permitted without a local work permit.'
                      : 'Unknown — verify local labour regulations.'}
                  </p>
                </div>
                <div className="rounded-[12px] border border-[#E2DDD5] p-3.5 dark:border-[#332F2A]">
                  <p className="font-semibold text-[#1C1917] dark:text-[#F5F2EB]">4. Tax residency &amp; 5. Employer approval</p>
                  <p className="mt-1 text-[#57534E] dark:text-[#A8A29E]">{destination.immigration.taxResidencyNote}</p>
                  <p className="mt-1 text-[#57534E] dark:text-[#A8A29E]">{destination.immigration.employerApprovalNote}</p>
                </div>
              </div>

              {destination.immigration.officialSourceUrl && (
                <a
                  href={destination.immigration.officialSourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2F5D50] hover:underline dark:text-[#52947E]"
                >
                  Official source: {destination.immigration.officialSourceLabel || destination.immigration.officialSourceUrl}
                  <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.5} />
                </a>
              )}
              <p className="text-[11px] text-[#57534E] dark:text-[#A8A29E]">
                Informational planning notes only — not legal or immigration advice. Always verify with the relevant embassy or immigration authority.
              </p>
            </div>
          )}

          {tab === 'safety' && (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-[#B45309] dark:text-[#F59E0B]" strokeWidth={1.5} />
                <SemanticLabel tone={safeMeta.tone}>{safeMeta.label}</SemanticLabel>
              </div>
              <p className="text-sm text-[#57534E] dark:text-[#A8A29E] leading-relaxed">{destination.safetyNotes}</p>
              {destination.safetyWarnings.length > 0 && (
                <ul className="list-disc pl-5 text-xs text-[#1C1917] dark:text-[#F5F2EB] space-y-1">
                  {destination.safetyWarnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              )}
              <div className="rounded-[12px] border border-[#E2DDD5] p-4 text-xs dark:border-[#332F2A]">
                <p className="font-semibold text-[#1C1917] dark:text-[#F5F2EB]">Healthcare considerations</p>
                <p className="mt-1 text-[#57534E] dark:text-[#A8A29E]">{destination.healthcareNotes}</p>
              </div>
            </div>
          )}

          {tab === 'map' && <CityMapPanel key={destination.id} destination={destination} places={cityPlaces} />}

          {tab === 'neighbourhoods' && (
            <div className="space-y-3">
              {destination.neighbourhoods.length === 0 ? (
                <p className="text-sm text-[#57534E] dark:text-[#A8A29E]">
                  Neighbourhood profiles awaiting research for {destination.city}.
                </p>
              ) : (
                destination.neighbourhoods.map((n) => (
                  <div key={n.id} className="rounded-[12px] border border-[#E2DDD5] p-4 dark:border-[#332F2A]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-display text-sm font-bold text-[#1C1917] dark:text-[#F5F2EB]">{n.name}</h3>
                      {n.typicalMonthlyRentGBP && (
                        <span className="font-mono text-xs text-[#57534E] dark:text-[#A8A29E] tabular-nums">
                          Typical monthly rent: {n.typicalMonthlyRentGBP}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-[#57534E] dark:text-[#A8A29E]">{n.vibe}</p>
                    <p className="mt-2 text-xs text-[#57534E] dark:text-[#A8A29E]">
                      Remote work: <strong className="text-[#1C1917] dark:text-[#F5F2EB]">{ratingTone(n.remoteWorkSuitability).label}</strong> · Walkability:{' '}
                      <strong className="text-[#1C1917] dark:text-[#F5F2EB]">{ratingTone(n.walkability).label}</strong> · {n.highlights.join(' · ')}
                    </p>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'saved' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
                  {cityPlaces.length} saved place{cityPlaces.length === 1 ? '' : 's'} in {destination.city}
                </p>
                <button
                  type="button"
                  onClick={() => onQuickSaveInCity(destination.city, destination.country)}
                  className="we-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                >
                  <Link2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Save a place in {destination.city}
                </button>
              </div>
              {cityPlaces.length === 0 ? (
                <p className="text-sm text-[#57534E] dark:text-[#A8A29E]">No saved places in {destination.city} yet.</p>
              ) : (
                <div className="divide-y divide-[#E2DDD5] rounded-[12px] border border-[#E2DDD5] dark:divide-[#332F2A] dark:border-[#332F2A]">
                  {cityPlaces.map((p) => (
                    <div key={p.id} className="flex items-center justify-between p-3 text-xs">
                      <div>
                        <p className="font-semibold text-[#1C1917] dark:text-[#F5F2EB]">{p.name}</p>
                        <p className="text-[#57534E] dark:text-[#A8A29E]">
                          {PLACE_CATEGORY_META[p.category].label}
                          {p.neighbourhood ? ` · ${p.neighbourhood}` : ''} · {p.status}
                        </p>
                      </div>
                      <span className="font-mono font-semibold text-[#1C1917] dark:text-[#F5F2EB] tabular-nums">
                        {p.price ? `${formatMoney(p.price, p.priceCurrency)}/${p.pricingFrequency}` : 'Price unknown'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'lifestyle' && (
            <div className="space-y-3 text-sm text-[#57534E] dark:text-[#A8A29E]">
              <p className="leading-relaxed">{destination.lifestyleSummary}</p>
              <div className="flex flex-wrap gap-3 text-xs">
                <span className="flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5 text-[#2F5D50] dark:text-[#52947E]" strokeWidth={1.5} />
                  Beaches: <strong className="text-[#1C1917] dark:text-[#F5F2EB]">{destination.hasBeaches ? 'Yes' : 'No'}</strong>
                </span>
                <span>·</span>
                <span>Mountains: <strong className="text-[#1C1917] dark:text-[#F5F2EB]">{destination.hasMountains ? 'Yes' : 'No'}</strong></span>
                <span>·</span>
                <span>Public transport: <strong className="text-[#1C1917] dark:text-[#F5F2EB]">{ratingTone(destination.publicTransport).label}</strong></span>
                <span>·</span>
                <span>Nomad community: <strong className="text-[#1C1917] dark:text-[#F5F2EB]">{ratingTone(destination.nomadCommunity).label}</strong></span>
              </div>
            </div>
          )}
        </div>
      </div>
      {planning && <PlanStayModal destination={destination} places={cityPlaces} onClose={() => setPlanning(false)} />}
    </div>
  );
};
