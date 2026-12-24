export interface WorkingHoursConversion {
  dateISO: string;
  employerTimeZone: string;
  destinationTimeZone: string;
  employerStart: string; // HH:MM
  employerEnd: string; // HH:MM
  localStart: string; // HH:MM
  localEnd: string; // HH:MM
  localStartMinutes: number; // 0..1439
  localEndMinutes: number; // 0..1439 (may be < localStartMinutes if crosses midnight)
  crossesMidnight: boolean;
  endDayOffset: 0 | 1 | -1;
  startDayOffset: 0 | 1 | -1;
  offsetDifferenceMinutes: number; // destination - employer
  employerOffsetLabel: string; // e.g. 'UTC+0' or 'UTC+1'
  destinationOffsetLabel: string; // e.g. 'UTC+5:45'
  employerDSTActive: boolean;
  destinationDSTActive: boolean;
  compatibleWithMaxFinish: boolean;
  compatibilityNote: string;
}

export interface ScheduleBlock {
  id: string;
  label: string;
  kind: 'sleep' | 'work' | 'gym' | 'meal' | 'free' | 'daylight';
  startHour: number; // 0..24
  endHour: number; // 0..24
}

function parseTimeToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

export function formatMinutesAsHHMM(totalMinutes: number): string {
  const normalized = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatOffsetMinutes(offsetMinutes: number): string {
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMinutes);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return m === 0 ? `UTC${sign}${h}` : `UTC${sign}${h}:${String(m).padStart(2, '0')}`;
}

/**
 * Returns the UTC offset in minutes for an IANA timezone at a given UTC Date.
 * Positive for east of UTC (e.g. Asia/Kathmandu -> +345, Asia/Bangkok -> +420),
 * negative for west of UTC (e.g. America/Bogota -> -300).
 */
export function getTimeZoneOffsetMinutes(timeZone: string, date: Date): number {
  const dtf = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = dtf.formatToParts(date);
  const map: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = Number(part.value);
    }
  }
  const asUtc = Date.UTC(
    map.year,
    (map.month || 1) - 1,
    map.day || 1,
    map.hour === 24 ? 0 : map.hour || 0,
    map.minute || 0,
    map.second || 0
  );
  // Truncate input date to seconds to match formatted precision
  const utcSeconds = Math.floor(date.getTime() / 1000) * 1000;
  return Math.round((asUtc - utcSeconds) / 60000);
}

/**
 * Checks if DST is active on a given date for an IANA time zone by comparing
 * its offset against January and July standard offsets.
 */
export function isDSTActive(timeZone: string, date: Date): boolean {
  const year = date.getUTCFullYear();
  const jan = getTimeZoneOffsetMinutes(timeZone, new Date(Date.UTC(year, 0, 15, 12, 0, 0)));
  const jul = getTimeZoneOffsetMinutes(timeZone, new Date(Date.UTC(year, 6, 15, 12, 0, 0)));
  if (jan === jul) return false;
  const standardOffset = Math.min(jan, jul);
  const current = getTimeZoneOffsetMinutes(timeZone, date);
  return current > standardOffset;
}

/**
 * Converts employer working hours on a specific calendar date (YYYY-MM-DD)
 * from employerTimeZone into destinationTimeZone with full quarter-hour & DST accuracy.
 */
export function convertWorkingHours(params: {
  employerTimeZone: string;
  destinationTimeZone: string;
  workStart: string; // '09:00'
  workEnd: string; // '17:00'
  dateISO: string; // '2026-01-15'
  maxLocalFinishTime?: string; // e.g. '23:30'
}): WorkingHoursConversion {
  const {
    employerTimeZone,
    destinationTimeZone,
    workStart,
    workEnd,
    dateISO,
    maxLocalFinishTime = '23:30',
  } = params;

  const [y, m, d] = dateISO.split('-').map(Number);
  const year = y || 2026;
  const month = (m || 1) - 1;
  const day = d || 15;

  const startMins = parseTimeToMinutes(workStart);
  const endMins = parseTimeToMinutes(workEnd);
  const shiftDuration = endMins >= startMins ? endMins - startMins : 1440 - startMins + endMins;

  // Approximate UTC instant at employer's start of shift, then refine with exact offset
  const probeUtc = new Date(Date.UTC(year, month, day, Math.floor(startMins / 60), startMins % 60, 0));
  const empOffsetStart = getTimeZoneOffsetMinutes(employerTimeZone, probeUtc);
  const actualStartUtc = new Date(probeUtc.getTime() - empOffsetStart * 60000);
  // Re-evaluate offset at exact instant to handle DST transition mornings accurately
  const refinedEmpOffset = getTimeZoneOffsetMinutes(employerTimeZone, actualStartUtc);
  const destOffsetAtStart = getTimeZoneOffsetMinutes(destinationTimeZone, actualStartUtc);

  const actualEndUtc = new Date(actualStartUtc.getTime() + shiftDuration * 60000);
  const destOffsetAtEnd = getTimeZoneOffsetMinutes(destinationTimeZone, actualEndUtc);

  const diffStart = destOffsetAtStart - refinedEmpOffset;
  const rawLocalStart = startMins + diffStart;
  const startDayOffset: 0 | 1 | -1 = rawLocalStart >= 1440 ? 1 : rawLocalStart < 0 ? -1 : 0;
  const localStartMinutes = ((rawLocalStart % 1440) + 1440) % 1440;

  // End time uses destOffsetAtEnd in case destination crosses DST during shift
  const rawLocalEndFromStartDay = rawLocalStart + shiftDuration + (destOffsetAtEnd - destOffsetAtStart);
  const crossesMidnight = Math.floor(rawLocalEndFromStartDay / 1440) !== Math.floor(rawLocalStart / 1440);
  const endDayOffset: 0 | 1 | -1 = rawLocalEndFromStartDay >= 1440 ? 1 : rawLocalEndFromStartDay < 0 ? -1 : 0;
  const localEndMinutes = ((rawLocalEndFromStartDay % 1440) + 1440) % 1440;

  const localStart = formatMinutesAsHHMM(localStartMinutes);
  const localEnd = formatMinutesAsHHMM(localEndMinutes);

  const maxFinishMins = parseTimeToMinutes(maxLocalFinishTime);
  // Effective finish relative to the start of the local shift day
  const effectiveFinishMinutes = crossesMidnight ? 1440 + localEndMinutes : localEndMinutes;
  // Treat 00:00 finish as 1440 when comparing with maxFinish like 23:30
  const effectiveMaxFinish = maxFinishMins === 0 ? 1440 : maxFinishMins;

  let compatibleWithMaxFinish = true;
  let compatibilityNote = 'Comfortable local working schedule.';

  if (crossesMidnight && localEndMinutes > 0) {
    compatibleWithMaxFinish = false;
    compatibilityNote = `Shift finishes after midnight at ${localEnd} (+1 day), beyond your ${maxLocalFinishTime} limit.`;
  } else if (effectiveFinishMinutes > effectiveMaxFinish) {
    compatibleWithMaxFinish = false;
    compatibilityNote = `Finishes at ${localEnd}, past your preferred ${maxLocalFinishTime} finish time.`;
  } else if (localStartMinutes < 6 * 60) {
    compatibleWithMaxFinish = false;
    compatibilityNote = `Very early local start (${localStart}) before 06:00.`;
  } else if (localStartMinutes >= 12 * 60) {
    compatibilityNote = `Mornings free until ${localStart}; afternoon/evening shift until ${localEnd}.`;
  } else {
    compatibilityNote = `Daytime overlap (${localStart}–${localEnd}) with free evenings.`;
  }

  return {
    dateISO,
    employerTimeZone,
    destinationTimeZone,
    employerStart: workStart,
    employerEnd: workEnd,
    localStart,
    localEnd,
    localStartMinutes,
    localEndMinutes,
    crossesMidnight: crossesMidnight && localEndMinutes !== 0,
    endDayOffset,
    startDayOffset,
    offsetDifferenceMinutes: diffStart,
    employerOffsetLabel: formatOffsetMinutes(refinedEmpOffset),
    destinationOffsetLabel: formatOffsetMinutes(destOffsetAtStart),
    employerDSTActive: isDSTActive(employerTimeZone, actualStartUtc),
    destinationDSTActive: isDSTActive(destinationTimeZone, actualStartUtc),
    compatibleWithMaxFinish,
    compatibilityNote,
  };
}

/**
 * Checks whether a coworking space's opening hours cover the user's converted local working hours.
 */
export function checkCoworkingCompatibility(
  conversion: WorkingHoursConversion,
  openHour?: number,
  closeHour?: number,
  access24Hour?: boolean | 'unknown'
): { status: 'compatible' | 'partial' | 'incompatible' | 'unknown'; note: string } {
  if (access24Hour === true) {
    return { status: 'compatible', note: '24-hour member access covers full shift.' };
  }
  if (openHour === undefined || closeHour === undefined) {
    return { status: 'unknown', note: 'Opening hours not verified.' };
  }
  const openMins = openHour * 60;
  const closeMins = closeHour * 60;

  if (conversion.crossesMidnight) {
    return {
      status: 'incompatible',
      note: `Shift runs past midnight (${conversion.localStart}–${conversion.localEnd}); 24-hour access needed.`,
    };
  }

  const endCheck = conversion.localEndMinutes === 0 ? 1440 : conversion.localEndMinutes;
  if (conversion.localStartMinutes >= openMins && endCheck <= closeMins) {
    return { status: 'compatible', note: 'Open throughout your entire working shift.' };
  }
  if (conversion.localStartMinutes < closeMins && endCheck > openMins) {
    return {
      status: 'partial',
      note: `Closes at ${formatMinutesAsHHMM(closeMins)} before your ${conversion.localEnd} finish.`,
    };
  }
  return {
    status: 'incompatible',
    note: 'Opening hours do not overlap your remote working schedule.',
  };
}

/**
 * Builds visual 24-hour daily blocks (sleep, gym, free time, meals, work, daylight)
 * adapted to whether the user works morning/daytime or afternoon/evening locally.
 */
export function build24HourSchedule(conversion: WorkingHoursConversion): {
  workBlocks: { start: number; end: number }[];
  sleepBlocks: { start: number; end: number }[];
  gymBlock: { start: number; end: number };
  mealHours: number[];
  daylightBlock: { start: number; end: number };
  freeBlocks: { start: number; end: number }[];
} {
  const startH = conversion.localStartMinutes / 60;
  const endH = conversion.localEndMinutes === 0 && !conversion.crossesMidnight ? 24 : conversion.localEndMinutes / 60;

  const workBlocks: { start: number; end: number }[] = conversion.crossesMidnight
    ? [
        { start: startH, end: 24 },
        { start: 0, end: endH },
      ]
    : [{ start: startH, end: endH }];

  // Heuristic sleep block: 8 hours finishing ~2.5h before morning shift or starting ~1h after late shift
  let sleepBlocks: { start: number; end: number }[];
  let gymBlock: { start: number; end: number };
  let mealHours: number[];

  if (conversion.crossesMidnight) {
    const sleepStart = Math.min(23.5, endH + 0.75);
    const sleepEnd = (sleepStart + 8) % 24;
    sleepBlocks =
      sleepEnd > sleepStart
        ? [{ start: sleepStart, end: sleepEnd }]
        : [
            { start: sleepStart, end: 24 },
            { start: 0, end: sleepEnd },
          ];
    gymBlock = { start: Math.min(13, sleepEnd + 1), end: Math.min(14.25, sleepEnd + 2.25) };
    mealHours = [sleepEnd + 0.5, Math.max(13.5, startH - 1), Math.min(20.5, startH + 3.5)];
  } else if (startH >= 13) {
    // Afternoon/evening shift (e.g. UK hours in Southeast Asia / Nepal)
    const sleepStart = endH >= 23 ? 0.5 : 23.5;
    const sleepEnd = (sleepStart + 7.5) % 24;
    sleepBlocks =
      sleepStart > sleepEnd
        ? [
            { start: sleepStart, end: 24 },
            { start: 0, end: sleepEnd },
          ]
        : [{ start: sleepStart, end: sleepEnd }];
    gymBlock = { start: 9, end: 10.25 };
    mealHours = [8.5, 12.75, 19];
  } else if (startH < 7) {
    // Early morning shift (e.g. UK hours in Colombia/Peru)
    sleepBlocks = [
      { start: 21.5, end: 24 },
      { start: 0, end: Math.max(4, startH - 0.5) },
    ];
    gymBlock = { start: endH + 1, end: endH + 2.25 };
    mealHours = [startH + 2, endH + 0.25, 19.5];
  } else {
    // Standard daytime shift
    sleepBlocks = [
      { start: 23, end: 24 },
      { start: 0, end: 7 },
    ];
    gymBlock = { start: endH + 0.75, end: endH + 2 };
    mealHours = [7.75, 13, 19.5];
  }

  // Approximate free time windows outside sleep & work
  const occupied: { start: number; end: number }[] = [...workBlocks, ...sleepBlocks].sort(
    (a, b) => a.start - b.start
  );
  const freeBlocks: { start: number; end: number }[] = [];
  let cursor = 0;
  for (const blk of occupied) {
    if (blk.start > cursor + 0.25) {
      freeBlocks.push({ start: cursor, end: blk.start });
    }
    cursor = Math.max(cursor, blk.end);
  }
  if (cursor < 23.75) {
    freeBlocks.push({ start: cursor, end: 24 });
  }

  return {
    workBlocks,
    sleepBlocks,
    gymBlock,
    mealHours,
    daylightBlock: { start: 6.25, end: 18.25 },
    freeBlocks,
  };
}
