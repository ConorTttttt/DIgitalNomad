import React, { useMemo, useState } from 'react';
import { AlertTriangle, Clock, Moon, Sun } from 'lucide-react';
import { useNomad } from '../../../context/NomadContext';
import {
  build24HourSchedule,
  checkCoworkingCompatibility,
  convertWorkingHours,
} from '../../../utils/timezoneEngine';
import { SemanticLabel } from '../../shared/StatusText';

const QUICK_ZONE_PRESETS = [
  { id: 'kathmandu', label: 'Nepal (UTC+5:45)', tz: 'Asia/Kathmandu' },
  { id: 'colombo', label: 'Sri Lanka (UTC+5:30)', tz: 'Asia/Colombo' },
  { id: 'chiang-mai', label: 'Thailand (UTC+7)', tz: 'Asia/Bangkok' },
  { id: 'tokyo', label: 'Japan (UTC+9)', tz: 'Asia/Tokyo' },
  { id: 'medellin', label: 'Colombia (UTC-5)', tz: 'America/Bogota' },
];

export const WorkingHoursPanel: React.FC = () => {
  const { state, allDestinations } = useNomad();
  const { preferences, savedPlaces } = state;

  const [selectedDestId, setSelectedDestId] = useState<string>('chiang-mai');
  const [testDate, setTestDate] = useState<string>('2026-01-15'); // Winter GMT default

  const dest = useMemo(
    () => allDestinations.find((d) => d.id === selectedDestId) || allDestinations[0],
    [allDestinations, selectedDestId]
  );

  const conversion = useMemo(
    () =>
      convertWorkingHours({
        employerTimeZone: preferences.employerTimeZone,
        destinationTimeZone: dest.timeZone,
        workStart: preferences.workStartTime,
        workEnd: preferences.workEndTime,
        dateISO: testDate,
        maxLocalFinishTime: preferences.maxLocalFinishTime,
      }),
    [preferences, dest.timeZone, testDate]
  );

  const winterConv = useMemo(
    () =>
      convertWorkingHours({
        employerTimeZone: preferences.employerTimeZone,
        destinationTimeZone: dest.timeZone,
        workStart: preferences.workStartTime,
        workEnd: preferences.workEndTime,
        dateISO: '2026-01-15',
        maxLocalFinishTime: preferences.maxLocalFinishTime,
      }),
    [preferences, dest.timeZone]
  );

  const summerConv = useMemo(
    () =>
      convertWorkingHours({
        employerTimeZone: preferences.employerTimeZone,
        destinationTimeZone: dest.timeZone,
        workStart: preferences.workStartTime,
        workEnd: preferences.workEndTime,
        dateISO: '2026-07-15',
        maxLocalFinishTime: preferences.maxLocalFinishTime,
      }),
    [preferences, dest.timeZone]
  );

  const schedule = useMemo(() => build24HourSchedule(conversion), [conversion]);

  const cityCoworking = useMemo(
    () =>
      savedPlaces.filter(
        (p) =>
          p.category === 'coworking' &&
          (p.destinationId === dest.id || p.city.toLowerCase() === dest.city.toLowerCase())
      ),
    [savedPlaces, dest]
  );

  const hourTicks = [0, 3, 6, 9, 12, 15, 18, 21, 24];

  return (
    <div className="space-y-6">
      {/* Controls & Quick Presets */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-end gap-4">
          <div className="min-w-[220px] flex-1">
            <label htmlFor="wh-dest" className="block text-xs font-medium text-slate-500 dark:text-slate-400">
              Destination time zone
            </label>
            <select
              id="wh-dest"
              value={selectedDestId}
              onChange={(e) => setSelectedDestId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              {allDestinations.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.city}, {d.country} ({d.timeZone})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="wh-date" className="block text-xs font-medium text-slate-500 dark:text-slate-400">
              Test date (DST-aware)
            </label>
            <input
              id="wh-date"
              type="date"
              value={testDate}
              onChange={(e) => setTestDate(e.target.value)}
              className="mt-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm tabular-nums text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTestDate('2026-01-15')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold ${
                testDate === '2026-01-15'
                  ? 'bg-[#0F1E36] text-white dark:bg-teal-600'
                  : 'border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200'
              }`}
            >
              <Moon className="h-3.5 w-3.5" />
              Winter (GMT)
            </button>
            <button
              type="button"
              onClick={() => setTestDate('2026-07-15')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold ${
                testDate === '2026-07-15'
                  ? 'bg-[#0F1E36] text-white dark:bg-teal-600'
                  : 'border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200'
              }`}
            >
              <Sun className="h-3.5 w-3.5" />
              Summer (BST)
            </button>
          </div>
        </div>

        {/* Quarter-hour & key edge-case presets */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mr-1">
            Quick test zones:
          </span>
          {QUICK_ZONE_PRESETS.map((preset) => {
            const exists = allDestinations.some((d) => d.id === preset.id);
            if (!exists) return null;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => setSelectedDestId(preset.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  selectedDestId === preset.id
                    ? 'bg-teal-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Converted Schedule Hero Summary */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-2 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Employer shift ({preferences.employerTimeZone}, {conversion.employerOffsetLabel})
              </p>
              <p className="mt-0.5 text-sm font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                {conversion.employerStart}–{conversion.employerEnd}{' '}
                {conversion.employerDSTActive ? '(Daylight Saving Active)' : '(Standard Time)'}
              </p>
            </div>
            <SemanticLabel tone={conversion.compatibleWithMaxFinish ? 'green' : 'amber'}>
              {conversion.compatibleWithMaxFinish ? 'Compatible with target finish' : 'Outside target finish'}
            </SemanticLabel>
          </div>

          <div className="mt-4 flex flex-wrap items-baseline gap-3">
            <Clock className="h-6 w-6 text-teal-600 shrink-0 self-center" />
            <span
              data-testid="converted-local-hours"
              className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums"
            >
              {conversion.localStart}–{conversion.localEnd}
            </span>
            {conversion.crossesMidnight && (
              <SemanticLabel tone="red">Crosses midnight (+1 day)</SemanticLabel>
            )}
            <span className="text-sm text-slate-500 dark:text-slate-400">
              in {dest.city} ({conversion.destinationOffsetLabel})
            </span>
          </div>

          <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
            {conversion.compatibilityNote}
          </p>

          {conversion.crossesMidnight && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                Overnight finish alert: finishing at {conversion.localEnd} the next morning requires 24-hour coworking access or reliable quiet apartment workspace.
              </span>
            </div>
          )}
        </div>

        {/* Winter vs Summer DST Comparison Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Seasonal DST Shift ({dest.city})
          </h3>
          <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/70">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Winter (15 Jan · {winterConv.employerOffsetLabel} → {winterConv.destinationOffsetLabel})
            </p>
            <p className="mt-1 text-lg font-bold text-slate-900 dark:text-white tabular-nums">
              {winterConv.localStart}–{winterConv.localEnd}
              {winterConv.crossesMidnight ? ' (+1d)' : ''}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/70">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Summer (15 Jul · {summerConv.employerOffsetLabel} → {summerConv.destinationOffsetLabel})
            </p>
            <p className="mt-1 text-lg font-bold text-slate-900 dark:text-white tabular-nums">
              {summerConv.localStart}–{summerConv.localEnd}
              {summerConv.crossesMidnight ? ' (+1d)' : ''}
            </p>
          </div>
        </div>
      </div>

      {/* Visual 24-Hour Daily Routine Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Visual 24-Hour Daily Schedule in {dest.city}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            How remote working hours align with sleep, daylight, gym sessions, suggested meals, and free time.
          </p>
        </div>

        <div className="space-y-3">
          {/* Working Hours Track */}
          <div>
            <div className="mb-1 flex justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
              <span>Remote Working Hours</span>
              <span className="tabular-nums text-teal-700 dark:text-teal-400">
                {conversion.localStart}–{conversion.localEnd}
              </span>
            </div>
            <div className="relative h-6 w-full overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-800">
              {schedule.workBlocks.map((b, idx) => (
                <div
                  key={idx}
                  style={{
                    left: `${(b.start / 24) * 100}%`,
                    width: `${((b.end - b.start) / 24) * 100}%`,
                  }}
                  className="absolute inset-y-0 bg-teal-600 text-[10px] font-semibold text-white flex items-center justify-center overflow-hidden"
                >
                  {b.end - b.start >= 1.5 ? 'Work' : ''}
                </div>
              ))}
            </div>
          </div>

          {/* Sleep & Gym Track */}
          <div>
            <div className="mb-1 flex justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
              <span>Estimated Sleep & Gym Window</span>
              <span className="text-slate-500 dark:text-slate-400">Navy = Sleep · Amber = Gym</span>
            </div>
            <div className="relative h-6 w-full overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-800">
              {schedule.sleepBlocks.map((b, idx) => (
                <div
                  key={idx}
                  style={{
                    left: `${(b.start / 24) * 100}%`,
                    width: `${((b.end - b.start) / 24) * 100}%`,
                  }}
                  className="absolute inset-y-0 bg-[#0F1E36] text-[10px] font-medium text-white flex items-center justify-center overflow-hidden dark:bg-slate-600"
                >
                  {b.end - b.start >= 1.5 ? 'Sleep' : ''}
                </div>
              ))}
              <div
                style={{
                  left: `${(schedule.gymBlock.start / 24) * 100}%`,
                  width: `${((schedule.gymBlock.end - schedule.gymBlock.start) / 24) * 100}%`,
                }}
                className="absolute inset-y-0 bg-amber-500 text-[10px] font-semibold text-white flex items-center justify-center overflow-hidden"
              >
                Gym
              </div>
            </div>
          </div>

          {/* Daylight & Free Time Track */}
          <div>
            <div className="mb-1 flex justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
              <span>Approximate Daylight & Free Time</span>
              <span className="text-slate-500 dark:text-slate-400">
                Suggested meals: {schedule.mealHours.map((h) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`).join(' · ')}
              </span>
            </div>
            <div className="relative h-6 w-full overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-800">
              <div
                style={{
                  left: `${(schedule.daylightBlock.start / 24) * 100}%`,
                  width: `${((schedule.daylightBlock.end - schedule.daylightBlock.start) / 24) * 100}%`,
                }}
                className="absolute inset-y-0 bg-amber-200/70 dark:bg-amber-900/40"
              />
              {schedule.freeBlocks.map((b, idx) => (
                <div
                  key={idx}
                  style={{
                    left: `${(b.start / 24) * 100}%`,
                    width: `${((b.end - b.start) / 24) * 100}%`,
                  }}
                  className="absolute inset-y-1 rounded-sm border border-emerald-500/60 bg-emerald-500/20 text-[10px] font-medium text-emerald-900 dark:text-emerald-200 flex items-center justify-center overflow-hidden"
                >
                  {b.end - b.start >= 1.5 ? 'Free' : ''}
                </div>
              ))}
            </div>
          </div>

          {/* Hour Scale */}
          <div className="flex justify-between text-[11px] font-mono text-slate-400 pt-1">
            {hourTicks.map((h) => (
              <span key={h}>{String(h).padStart(2, '0')}:00</span>
            ))}
          </div>
        </div>
      </div>

      {/* Saved Coworking Space Compatibility */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-base font-bold text-slate-900 dark:text-white">
          Coworking Space Opening-Hours Compatibility in {dest.city}
        </h3>
        {cityCoworking.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            No saved coworking spaces in {dest.city} yet. Save a coworking space to check opening-hour overlap against {conversion.localStart}–{conversion.localEnd}.
          </p>
        ) : (
          <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {cityCoworking.map((cw) => {
              const compat = checkCoworkingCompatibility(
                conversion,
                cw.coworkingDetails?.openHour,
                cw.coworkingDetails?.closeHour,
                cw.coworkingDetails?.access24Hour
              );
              const tone =
                compat.status === 'compatible'
                  ? 'green'
                  : compat.status === 'partial'
                    ? 'amber'
                    : compat.status === 'incompatible'
                      ? 'red'
                      : 'grey';
              return (
                <div
                  key={cw.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
                >
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">{cw.name}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Hours: {cw.coworkingDetails?.membershipHours || cw.openingHours || 'Unknown'} · {compat.note}
                    </p>
                  </div>
                  <SemanticLabel tone={tone}>
                    {compat.status === 'compatible'
                      ? 'Compatible'
                      : compat.status === 'partial'
                        ? 'Partial overlap'
                        : compat.status === 'incompatible'
                          ? 'Incompatible'
                          : 'Unknown hours'}
                  </SemanticLabel>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
