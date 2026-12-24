import React, { useMemo, useState } from 'react';
import { AlertTriangle, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { useNomad } from '../../../context/NomadContext';
import type { VisaStayLog } from '../../../types/nomad';
import { evaluateVisaDayTracker } from '../../../utils/tripValidator';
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
      <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
        <ShieldAlert className="h-5 w-5 shrink-0 text-amber-600 mt-0.5" />
        <div className="space-y-1">
          <p className="font-semibold">
            Immigration, remote-working legality, and tax residency disclaimer
          </p>
          <p>
            Visa-free entry does not automatically grant legal permission to work remotely. Always separate entry permission, remote-working permission, local employment prohibition, tax residency thresholds, and employer overseas approval. Verify every stay against official embassy or government immigration sources for your passport ({preferences.passportNationality || 'not set'}).
          </p>
        </div>
      </div>

      {/* Configurable Visa Day Tracker */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Visa Day Allowance Tracker
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Supports per-entry, rolling 180-day, and calendar-year counting rules.
              </p>
            </div>
            <div>
              <label htmlFor="visa-ref-date" className="block text-[11px] text-slate-500">
                Evaluate on date
              </label>
              <input
                id="visa-ref-date"
                type="date"
                value={refDate}
                onChange={(e) => setRefDate(e.target.value)}
                className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>

          {progressList.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No stay logs recorded yet. Add an entry/exit log to track remaining allowance.
            </p>
          ) : (
            <div className="space-y-3">
              {progressList.map((item) => {
                const pct = Math.min(100, Math.round((item.daysUsed / item.maxAllowedDays) * 100));
                return (
                  <div
                    key={item.country}
                    className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">
                          {item.country}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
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
                    <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        style={{ width: `${pct}%` }}
                        className={`h-full rounded-full ${
                          item.exceedsAllowance
                            ? 'bg-red-600'
                            : pct >= 80
                              ? 'bg-amber-500'
                              : 'bg-teal-600'
                        }`}
                      />
                    </div>
                    <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                      {item.daysUsed} of {item.maxAllowedDays} days used
                    </p>
                  </div>
                );
              })}
            </div>
          )}

          {/* Logged Stays */}
          {visaLogs.length > 0 && (
            <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                Recorded Stay Entries
              </p>
              <div className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
                {visaLogs.map((log) => (
                  <div key={log.id} className="flex items-center justify-between py-2">
                    <div>
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {log.country}
                      </span>{' '}
                      <span className="tabular-nums text-slate-500">
                        {log.entryDate} → {log.exitDate}
                      </span>
                      <span className="ml-1.5 text-slate-400">
                        ({log.countingRule.replace('_', ' ')}, max {log.maxAllowedDays}d)
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteVisaLog(log.id)}
                      aria-label={`Delete ${log.country} stay log`}
                      className="text-red-600 hover:underline dark:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Add Stay Log Form */}
        <form
          onSubmit={handleAddLog}
          className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900"
        >
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Log Entry / Planned Stay
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Country
              </label>
              <input
                type="text"
                required
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Counting rule
              </label>
              <select
                value={countingRule}
                onChange={(e) => setCountingRule(e.target.value as VisaStayLog['countingRule'])}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="per_entry">Per entry</option>
                <option value="rolling_180">Rolling 180-day window</option>
                <option value="calendar_year">Calendar year</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Entry date
              </label>
              <input
                type="date"
                required
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Exit date
              </label>
              <input
                type="date"
                required
                value={exitDate}
                onChange={(e) => setExitDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Configured max allowed days
              </label>
              <input
                type="number"
                min={1}
                value={maxAllowedDays}
                onChange={(e) => setMaxAllowedDays(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Notes (optional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. DTV or visa-exempt entry"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F1E36] px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-teal-600 dark:hover:bg-teal-500"
          >
            <Plus className="h-4 w-4" />
            Add Visa Stay Log
          </button>
        </form>
      </div>

      {/* 5-Way Immigration Reference Matrix */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Destination Immigration & Remote-Work Matrix (Demonstration Summary)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Separating entry allowance, remote-working permission, local employment, and dedicated nomad visas.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400">
            <AlertTriangle className="h-3.5 w-3.5" />
            Verify official embassy rules before travel
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="py-2.5 pr-4 font-semibold">Destination</th>
                <th className="py-2.5 pr-4 font-semibold">Entry Allowance</th>
                <th className="py-2.5 pr-4 font-semibold">Remote Work Status</th>
                <th className="py-2.5 pr-4 font-semibold">Nomad Visa</th>
                <th className="py-2.5 pr-4 font-semibold">Counting Rule</th>
                <th className="py-2.5 font-semibold">Confidence</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {allDestinations.slice(0, 14).map((d) => {
                const rw = remoteWorkPermissionMeta(d.immigration.remoteWorkingPermission);
                return (
                  <tr key={d.id}>
                    <td className="py-2.5 pr-4 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                      {d.city}, {d.country}
                    </td>
                    <td className="py-2.5 pr-4 text-slate-600 dark:text-slate-300 tabular-nums">
                      {d.immigration.visaFreeDays !== undefined
                        ? `${d.immigration.visaFreeDays} days`
                        : 'Unknown'}
                    </td>
                    <td className="py-2.5 pr-4">
                      <SemanticLabel tone={rw.tone}>{rw.label}</SemanticLabel>
                    </td>
                    <td className="py-2.5 pr-4 text-slate-600 dark:text-slate-300">
                      {d.immigration.digitalNomadVisaAvailable === true
                        ? d.immigration.digitalNomadVisaName || 'Available'
                        : d.immigration.digitalNomadVisaAvailable === false
                          ? 'None'
                          : 'Unknown'}
                    </td>
                    <td className="py-2.5 pr-4 text-slate-500 capitalize">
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
