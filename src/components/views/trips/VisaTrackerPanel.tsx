import React, { useMemo, useState } from 'react';
import { AlertTriangle, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { useNomad } from '../../../context/NomadContext';
import type { VisaStayLog } from '../../../types/nomad';
import { evaluateVisaDayTracker } from '../../../utils/tripValidator';
import { DocumentsPanel } from './DocumentsPanel';
import { remoteWorkPermissionMeta, SemanticLabel } from '../../shared/StatusText';

export const VisaTrackerPanel: React.FC = () => {
  const { state, allDestinations, upsertVisaLog, deleteVisaLog } = useNomad();
  const { visaLogs, preferences } = state;

  const [country, setCountry] = useState('Thailand');
  const [entryDate, setEntryDate] = useState('2026-03-01');
  const [exitDate, setExitDate] = useState('2026-03-31');
  const [countingRule, setCountingRule] = useState<VisaStayLog['countingRule']>('per_entry');
  const [maxAllowedDays, setMaxAllowedDays] = useState('60');
  const [notes, setNotes] = useState('');
  const [refDate, setRefDate] = useState('2026-04-01');

  const progressList = useMemo(
    () => evaluateVisaDayTracker(visaLogs, refDate),
    [visaLogs, refDate]
  );

  const handleAddLog = (e: React.FormEvent) => {
    e.preventDefault();
    if (!country.trim() || !entryDate || !exitDate) return;
    upsertVisaLog({
      id: `vstay-${Date.now()}`,
      country: country.trim(),
      entryDate,
      exitDate,
      countingRule,
      maxAllowedDays: Math.max(1, Number(maxAllowedDays) || 30),
      notes: notes.trim() || undefined,
    });
    setNotes('');
  };

  return (
    <div className="space-y-6">
      {/* Legal Verification Notice */}
      <div className="flex items-start gap-3 rounded-2xl border border-[#B45309]/25 bg-[#B45309]/8 p-4 text-xs text-[#1C1917] dark:border-[#F59E0B]/30 dark:bg-[#F59E0B]/10 dark:text-[#F5F2EB]">
        <ShieldAlert
          className="h-5 w-5 shrink-0 text-[#B45309] dark:text-[#F59E0B] mt-0.5"
          strokeWidth={1.5}
        />
        <div className="space-y-1">
          <p className="font-semibold text-[#B45309] dark:text-[#F59E0B]">
            Immigration, remote-working legality, and tax residency disclaimer
          </p>
          <p className="text-[#57534E] dark:text-[#A8A29E] leading-relaxed">
            Visa-free entry does not automatically grant legal permission to work remotely. Always separate entry permission, remote-working permission, local employment prohibition, tax residency thresholds, and employer overseas approval. Verify every stay against official embassy or government immigration sources for your passport ({preferences.passportNationality || 'not set'}).
          </p>
        </div>
      </div>

      <DocumentsPanel />

      {/* Configurable Visa Day Tracker */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="we-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F2EB]">
                Visa Day Allowance Tracker
              </h3>
              <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
                Supports per-entry, rolling 180-day, and calendar-year counting rules.
              </p>
            </div>
            <div>
              <label
                htmlFor="visa-ref-date"
                className="block text-[11px] font-medium text-[#57534E] dark:text-[#A8A29E]"
              >
                Evaluate on date
              </label>
              <input
                id="visa-ref-date"
                type="date"
                value={refDate}
                onChange={(e) => setRefDate(e.target.value)}
                className="we-input mt-1 px-2.5 py-1 text-xs font-mono tabular-nums"
              />
            </div>
          </div>

          {progressList.length === 0 ? (
            <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
              No stay logs recorded yet. Add an entry/exit log to track remaining allowance.
            </p>
          ) : (
            <div className="space-y-3">
              {progressList.map((item) => {
                const pct = Math.min(100, Math.round((item.daysUsed / item.maxAllowedDays) * 100));
                return (
                  <div
                    key={item.country}
                    className="rounded-xl border border-[#E2DDD5] bg-[#F7F5F0]/50 p-3.5 dark:border-[#332F2A] dark:bg-[#161513]/50"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="font-display text-sm font-bold text-[#1C1917] dark:text-[#F5F2EB]">
                          {item.country}
                        </p>
                        <p className="text-[11px] text-[#57534E] dark:text-[#A8A29E]">
                          {item.ruleDescription}
                        </p>
                      </div>
                      <SemanticLabel
                        tone={
                          item.exceedsAllowance
                            ? 'red'
                            : item.daysRemaining <= 10
                              ? 'amber'
                              : 'green'
                        }
                      >
                        {item.exceedsAllowance
                          ? `Over by ${Math.abs(item.daysRemaining)}d`
                          : `${item.daysRemaining}d remaining`}
                      </SemanticLabel>
                    </div>
                    <div className="mt-3 we-progress-track">
                      <div
                        style={{ width: `${pct}%` }}
                        className={`we-progress-fill ${
                          item.exceedsAllowance
                            ? 'bg-[#B91C1C] dark:bg-[#EF4444]'
                            : pct >= 80
                              ? 'bg-[#B45309] dark:bg-[#F59E0B]'
                              : 'bg-[#2F5D50] dark:bg-[#52947E]'
                        }`}
                      />
                    </div>
                    <div className="mt-2 flex items-center justify-between text-xs text-[#57534E] dark:text-[#A8A29E] font-mono tabular-nums">
                      <span>
                        {item.daysUsed} / {item.maxAllowedDays} days used
                      </span>
                      <span>{pct}%</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Logged Stays */}
          {visaLogs.length > 0 && (
            <div className="border-t border-[#E2DDD5] pt-3 dark:border-[#332F2A]">
              <p className="text-xs font-semibold text-[#1C1917] dark:text-[#F5F2EB] mb-2">
                Recorded Stay Entries
              </p>
              <div className="divide-y divide-[#E2DDD5] text-xs dark:divide-[#332F2A]">
                {visaLogs.map((log) => (
                  <div key={log.id} className="flex items-center justify-between py-2 gap-2">
                    <div className="min-w-0">
                      <span className="font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
                        {log.country}
                      </span>{' '}
                      <span className="font-mono tabular-nums text-[#57534E] dark:text-[#A8A29E]">
                        {log.entryDate} → {log.exitDate}
                      </span>
                      <span className="ml-1.5 text-[#57534E] dark:text-[#A8A29E]">
                        ({log.countingRule.replace('_', ' ')}, max{' '}
                        <span className="font-mono tabular-nums">{log.maxAllowedDays}d</span>)
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteVisaLog(log.id)}
                      aria-label={`Delete ${log.country} stay log`}
                      className="rounded-[10px] p-1.5 text-[#B91C1C] hover:bg-[#B91C1C]/10 transition-colors duration-150 dark:text-[#EF4444] dark:hover:bg-[#EF4444]/15"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Add Stay Log Form */}
        <form onSubmit={handleAddLog} className="we-card p-5 space-y-4">
          <h3 className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F2EB]">
            Log Entry / Planned Stay
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
                Country
              </label>
              <input
                type="text"
                required
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="we-input mt-1 w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
                Counting rule
              </label>
              <select
                value={countingRule}
                onChange={(e) => setCountingRule(e.target.value as VisaStayLog['countingRule'])}
                className="we-input mt-1 w-full px-3 py-2 text-sm"
              >
                <option value="per_entry">Per entry</option>
                <option value="rolling_180">Rolling 180-day window</option>
                <option value="calendar_year">Calendar year</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
                Entry date
              </label>
              <input
                type="date"
                required
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                className="we-input mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
                Exit date
              </label>
              <input
                type="date"
                required
                value={exitDate}
                onChange={(e) => setExitDate(e.target.value)}
                className="we-input mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
                Configured max allowed days
              </label>
              <input
                type="number"
                min={1}
                value={maxAllowedDays}
                onChange={(e) => setMaxAllowedDays(e.target.value)}
                className="we-input mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
                Notes (optional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. DTV or visa-exempt entry"
                className="we-input mt-1 w-full px-3 py-2 text-sm"
              />
            </div>
          </div>
          <button
            type="submit"
            className="we-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-sm"
          >
            <Plus className="h-4 w-4" strokeWidth={1.5} />
            Add Visa Stay Log
          </button>
        </form>
      </div>

      {/* 5-Way Immigration Reference Matrix */}
      <div className="we-card p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F2EB]">
              Destination Immigration &amp; Remote-Work Matrix (Demonstration Summary)
            </h3>
            <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
              Separating entry allowance, remote-working permission, local employment, and dedicated nomad visas.
            </p>
          </div>
          <SemanticLabel tone="amber">
            <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.5} />
            Verify official embassy rules before travel
          </SemanticLabel>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E2DDD5] text-[#57534E] dark:border-[#332F2A] dark:text-[#A8A29E]">
                <th className="py-2.5 pr-4 font-semibold">Destination</th>
                <th className="py-2.5 pr-4 font-semibold">Entry Allowance</th>
                <th className="py-2.5 pr-4 font-semibold">Remote Work Status</th>
                <th className="py-2.5 pr-4 font-semibold">Nomad Visa</th>
                <th className="py-2.5 pr-4 font-semibold">Counting Rule</th>
                <th className="py-2.5 font-semibold">Confidence</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2DDD5] dark:divide-[#332F2A]">
              {allDestinations.slice(0, 14).map((d) => {
                const rw = remoteWorkPermissionMeta(d.immigration.remoteWorkingPermission);
                return (
                  <tr
                    key={d.id}
                    className="hover:bg-[#EFECE6]/50 transition-colors duration-150 dark:hover:bg-[#2A2723]/50"
                  >
                    <td className="py-2.5 pr-4 font-semibold text-[#1C1917] dark:text-[#F5F2EB] whitespace-nowrap">
                      {d.city}, {d.country}
                    </td>
                    <td className="py-2.5 pr-4 text-[#57534E] dark:text-[#A8A29E] font-mono tabular-nums">
                      {d.immigration.visaFreeDays !== undefined
                        ? `${d.immigration.visaFreeDays} days`
                        : 'Unknown'}
                    </td>
                    <td className="py-2.5 pr-4">
                      <SemanticLabel tone={rw.tone}>{rw.label}</SemanticLabel>
                    </td>
                    <td className="py-2.5 pr-4 text-[#57534E] dark:text-[#A8A29E]">
                      {d.immigration.digitalNomadVisaAvailable === true
                        ? d.immigration.digitalNomadVisaName || 'Available'
                        : d.immigration.digitalNomadVisaAvailable === false
                          ? 'None'
                          : 'Unknown'}
                    </td>
                    <td className="py-2.5 pr-4 text-[#57534E] dark:text-[#A8A29E] capitalize">
                      {d.immigration.countingRule.replace('_', ' ')}
                    </td>
                    <td className="py-2.5">
                      <SemanticLabel
                        tone={
                          d.immigration.confidence === 'awaiting_research'
                            ? 'grey'
                            : d.immigration.confidence === 'demonstration'
                              ? 'amber'
                              : 'teal'
                        }
                      >
                        {d.immigration.confidence === 'awaiting_research'
                          ? 'Awaiting research'
                          : d.immigration.confidence === 'demonstration'
                            ? 'Demo — verify'
                            : `Updated ${d.immigration.lastVerifiedDate ?? ''}`}
                      </SemanticLabel>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
