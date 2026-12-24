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
      <div className="we-card p-5 space-y-4">
        <div className="flex flex-wrap items-end gap-4">
          <div className="min-w-[220px] flex-1">
            <label
              htmlFor="wh-dest"
              className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]"
            >
              Destination time zone
            </label>
            <select
              id="wh-dest"
              value={selectedDestId}
              onChange={(e) => setSelectedDestId(e.target.value)}
              className="we-input mt-1 w-full px-3 py-2 text-sm font-medium"
            >
              {allDestinations.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.city}, {d.country} ({d.timeZone})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="wh-date"
              className="block text-xs font-medium text-[#57534E] dark:text-[#A8A29E]"
            >
              Test date (DST-aware)
            </label>
            <input
              id="wh-date"
              type="date"
              value={testDate}
              onChange={(e) => setTestDate(e.target.value)}
              className="we-input mt-1 px-3 py-2 text-sm font-mono tabular-nums"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTestDate('2026-01-15')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold ${
                testDate === '2026-01-15' ? 'we-chip-sage' : 'we-chip-neutral'
              }`}
            >
              <Moon className="h-3.5 w-3.5" strokeWidth={1.5} />
              Winter (GMT)
            </button>
            <button
              type="button"
              onClick={() => setTestDate('2026-07-15')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold ${
                testDate === '2026-07-15' ? 'we-chip-sage' : 'we-chip-neutral'
              }`}
            >
              <Sun className="h-3.5 w-3.5" strokeWidth={1.5} />
              Summer (BST)
            </button>
          </div>
        </div>

        {/* Quarter-hour & key edge-case presets */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <span className="text-xs font-medium text-[#57534E] dark:text-[#A8A29E] mr-1">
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
                className={`px-3 py-1 text-xs font-medium ${
                  selectedDestId === preset.id ? 'we-chip-sage font-semibold' : 'we-chip-neutral'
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
        <div className="we-card p-5 lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-[#57534E] dark:text-[#A8A29E]">
                Employer shift ({preferences.employerTimeZone}, {conversion.employerOffsetLabel})
              </p>
              <p className="mt-0.5 text-sm font-semibold text-[#1C1917] dark:text-[#F5F2EB] font-mono tabular-nums">
                {conversion.employerStart}–{conversion.employerEnd}{' '}
                <span className="font-sans font-normal text-[#57534E] dark:text-[#A8A29E]">
                  {conversion.employerDSTActive ? '(Daylight Saving Active)' : '(Standard Time)'}
                </span>
              </p>
            </div>
            <SemanticLabel tone={conversion.compatibleWithMaxFinish ? 'green' : 'amber'}>
              {conversion.compatibleWithMaxFinish
                ? 'Compatible with target finish'
                : 'Outside target finish'}
            </SemanticLabel>
          </div>

          <div className="mt-4 flex flex-wrap items-baseline gap-3">
            <Clock
              className="h-6 w-6 text-[#2F5D50] dark:text-[#52947E] shrink-0 self-center"
              strokeWidth={1.5}
            />
            <span
              data-testid="converted-local-hours"
              className="text-3xl font-bold tracking-tight text-[#1C1917] dark:text-[#F5F2EB] font-mono tabular-nums"
            >
              {conversion.localStart}–{conversion.localEnd}
            </span>
            {conversion.crossesMidnight && (
              <SemanticLabel tone="red">Crosses midnight (+1 day)</SemanticLabel>
            )}
            <span className="text-sm text-[#57534E] dark:text-[#A8A29E]">
              in {dest.city} ({conversion.destinationOffsetLabel})
            </span>
          </div>

          <p className="mt-3 text-sm text-[#57534E] dark:text-[#A8A29E] leading-relaxed">
            {conversion.compatibilityNote}
          </p>

          {conversion.crossesMidnight && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#B91C1C]/25 bg-[#B91C1C]/8 p-3 text-xs text-[#B91C1C] dark:border-[#EF4444]/30 dark:bg-[#EF4444]/12 dark:text-[#EF4444]">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" strokeWidth={1.5} />
              <span>
                Overnight finish alert: finishing at{' '}
                <span className="font-mono tabular-nums font-semibold">{conversion.localEnd}</span>{' '}
                the next morning requires 24-hour coworking access or reliable quiet apartment workspace.
              </span>
            </div>
          )}
        </div>

        {/* Winter vs Summer DST Comparison Card */}
        <div className="we-card p-5 space-y-3">
          <h3 className="font-display text-sm font-bold text-[#1C1917] dark:text-[#F5F2EB]">
            Seasonal DST Shift ({dest.city})
          </h3>
          <div className="we-subsurface p-3.5">
            <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
              Winter (15 Jan ·{' '}
              <span className="font-mono tabular-nums">
                {winterConv.employerOffsetLabel} → {winterConv.destinationOffsetLabel}
              </span>
              )
            </p>
            <p className="mt-1 text-lg font-bold text-[#1C1917] dark:text-[#F5F2EB] font-mono tabular-nums">
              {winterConv.localStart}–{winterConv.localEnd}
              {winterConv.crossesMidnight ? ' (+1d)' : ''}
            </p>
          </div>
          <div className="we-subsurface p-3.5">
            <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
              Summer (15 Jul ·{' '}
              <span className="font-mono tabular-nums">
                {summerConv.employerOffsetLabel} → {summerConv.destinationOffsetLabel}
              </span>
              )
            </p>
            <p className="mt-1 text-lg font-bold text-[#1C1917] dark:text-[#F5F2EB] font-mono tabular-nums">
              {summerConv.localStart}–{summerConv.localEnd}
              {summerConv.crossesMidnight ? ' (+1d)' : ''}
            </p>
          </div>
        </div>
      </div>

      {/* Visual 24-Hour Daily Routine Bars (Sleek 4px Progress Tracks) */}
      <div className="we-card p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F2EB]">
              Visual 24-Hour Daily Schedule in {dest.city}
            </h3>
            <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
              How remote working hours align with sleep, daylight, gym sessions, suggested meals, and free time.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EFECE6] px-2.5 py-0.5 text-[#1C1917] dark:bg-[#2A2723] dark:text-[#F5F2EB]">
              <span className="h-2 w-2 rounded-full bg-[#2F5D50] dark:bg-[#52947E]" />
              Work
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EFECE6] px-2.5 py-0.5 text-[#1C1917] dark:bg-[#2A2723] dark:text-[#F5F2EB]">
              <span className="h-2 w-2 rounded-full bg-[#1C1917] dark:bg-[#A8A29E]" />
              Sleep
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EFECE6] px-2.5 py-0.5 text-[#1C1917] dark:bg-[#2A2723] dark:text-[#F5F2EB]">
              <span className="h-2 w-2 rounded-full bg-[#B45309] dark:bg-[#F59E0B]" />
              Gym
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EFECE6] px-2.5 py-0.5 text-[#1C1917] dark:bg-[#2A2723] dark:text-[#F5F2EB]">
              <span className="h-2 w-2 rounded-full bg-[#2F5D50]/50 dark:bg-[#52947E]/60" />
              Free time
            </span>
          </div>
        </div>

        <div className="space-y-4">
          {/* Working Hours Track */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
                  Remote Working Hours
                </span>
                <SemanticLabel tone={conversion.crossesMidnight ? 'red' : 'teal'}>
                  {conversion.crossesMidnight ? 'Overnight shift' : 'Same-day shift'}
                </SemanticLabel>
              </div>
              <span className="font-mono tabular-nums font-semibold text-[#2F5D50] dark:text-[#52947E]">
                {conversion.localStart}–{conversion.localEnd}
              </span>
            </div>
            <div className="relative we-progress-track">
              {schedule.workBlocks.map((b, idx) => (
                <div
                  key={idx}
                  style={{
                    left: `${(b.start / 24) * 100}%`,
                    width: `${((b.end - b.start) / 24) * 100}%`,
                  }}
                  className="absolute inset-y-0 rounded-full bg-[#2F5D50] dark:bg-[#52947E]"
                />
              ))}
            </div>
          </div>

          {/* Sleep & Gym Track */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
                Estimated Sleep &amp; Gym Window
              </span>
              <span className="font-mono tabular-nums text-[#57534E] dark:text-[#A8A29E]">
                Gym {String(Math.floor(schedule.gymBlock.start)).padStart(2, '0')}:00–
                {String(Math.floor(schedule.gymBlock.end)).padStart(2, '0')}:00
              </span>
            </div>
            <div className="relative we-progress-track">
              {schedule.sleepBlocks.map((b, idx) => (
                <div
                  key={idx}
                  style={{
                    left: `${(b.start / 24) * 100}%`,
                    width: `${((b.end - b.start) / 24) * 100}%`,
                  }}
                  className="absolute inset-y-0 rounded-full bg-[#1C1917] dark:bg-[#A8A29E]"
                />
              ))}
              <div
                style={{
                  left: `${(schedule.gymBlock.start / 24) * 100}%`,
                  width: `${((schedule.gymBlock.end - schedule.gymBlock.start) / 24) * 100}%`,
                }}
                className="absolute inset-y-0 rounded-full bg-[#B45309] dark:bg-[#F59E0B]"
              />
            </div>
          </div>

          {/* Daylight & Free Time Track */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
                Approximate Daylight &amp; Free Time
              </span>
              <span className="font-mono tabular-nums text-[#57534E] dark:text-[#A8A29E]">
                Meals:{' '}
                {schedule.mealHours
                  .map(
                    (h) =>
                      `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`
                  )
                  .join(' · ')}
              </span>
            </div>
            <div className="relative we-progress-track">
              <div
                style={{
                  left: `${(schedule.daylightBlock.start / 24) * 100}%`,
                  width: `${((schedule.daylightBlock.end - schedule.daylightBlock.start) / 24) * 100}%`,
                }}
                className="absolute inset-y-0 rounded-full bg-[#B45309]/25 dark:bg-[#F59E0B]/25"
              />
              {schedule.freeBlocks.map((b, idx) => (
                <div
                  key={idx}
                  style={{
                    left: `${(b.start / 24) * 100}%`,
                    width: `${((b.end - b.start) / 24) * 100}%`,
                  }}
                  className="absolute inset-y-0 rounded-full bg-[#2F5D50]/65 dark:bg-[#52947E]/75"
                />
              ))}
            </div>
          </div>

          {/* Hour Scale */}
          <div className="flex justify-between text-[11px] font-mono tabular-nums text-[#57534E] dark:text-[#A8A29E] pt-1 border-t border-[#E2DDD5] dark:border-[#332F2A]">
            {hourTicks.map((h) => (
              <span key={h}>{String(h).padStart(2, '0')}:00</span>
            ))}
          </div>
        </div>
      </div>

      {/* Saved Coworking Space Compatibility */}
      <div className="we-card p-5">
        <h3 className="font-display text-base font-bold text-[#1C1917] dark:text-[#F5F2EB]">
          Coworking Space Opening-Hours Compatibility in {dest.city}
        </h3>
        {cityCoworking.length === 0 ? (
          <p className="mt-2 text-xs text-[#57534E] dark:text-[#A8A29E]">
            No saved coworking spaces in {dest.city} yet. Save a coworking space to check opening-hour overlap against{' '}
            <span className="font-mono tabular-nums">
              {conversion.localStart}–{conversion.localEnd}
            </span>
            .
          </p>
        ) : (
          <div className="mt-3 divide-y divide-[#E2DDD5] dark:divide-[#332F2A]">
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
                    <p className="font-semibold text-[#1C1917] dark:text-[#F5F2EB]">{cw.name}</p>
                    <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
                      Hours:{' '}
                      <span className="font-mono tabular-nums">
                        {cw.coworkingDetails?.membershipHours || cw.openingHours || 'Unknown'}
                      </span>{' '}
                      · {compat.note}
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
