import type { Destination, DestinationStay, ImmigrationInfo, VisaStayLog } from '../types/nomad';
import { countryId, countryImmigration } from './countries';

const DAY_MS = 86400000;
const dayNumber = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / DAY_MS;

export interface VisaLengthIssue {
  /** The stay during which the limit is passed. */
  stayId: string;
  country: string;
  /** Counting both the arrival and departure day. */
  days: number;
  allowed: number;
  rule: ImmigrationInfo['countingRule'];
  immigration: ImmigrationInfo;
}

type VisaStay = Pick<DestinationStay, 'id' | 'destinationId' | 'country' | 'arrivalDate' | 'departureDate' | 'visaStatus'>;

/**
 * Finds stays longer than the visa-free days recorded for a country. Back-to-back stays in one
 * country count as one visit. Stays with an approved visa are left out, since its own limit applies.
 */
export function checkVisaLength(
  stays: VisaStay[],
  destinations: Destination[],
  visaLogs: VisaStayLog[] = []
): VisaLengthIssue[] {
  const byCountry = new Map<string, { stay: VisaStay; from: number; to: number }[]>();
  for (const stay of stays) {
    const [from, to] = [dayNumber(stay.arrivalDate), dayNumber(stay.departureDate)];
    if (stay.visaStatus === 'approved' || !(to >= from)) continue;
    const id = countryId(stay.country);
    byCountry.set(id, [...(byCountry.get(id) ?? []), { stay, from, to }]);
  }

  const issues: VisaLengthIssue[] = [];
  for (const [id, visits] of byCountry) {
    const immigration = countryImmigration(destinations.filter((d) => countryId(d.country) === id))?.immigration;
    const allowed = immigration?.visaFreeDays;
    if (!immigration || allowed === undefined) continue;
    visits.sort((a, b) => a.from - b.from);
    const report = (stay: VisaStay, days: number) =>
      issues.push({ stayId: stay.id, country: stay.country, days, allowed, rule: immigration.countingRule, immigration });

    if (immigration.countingRule === 'rolling_180' || immigration.countingRule === 'calendar_year') {
      const rolling = immigration.countingRule === 'rolling_180';
      const logged = visaLogs
        .filter((l) => countryId(l.country) === id)
        .map((l) => ({ from: dayNumber(l.entryDate), to: dayNumber(l.exitDate) }));
      const inCountry = new Set<number>();
      for (const { from, to } of [...logged, ...visits]) for (let d = from; d <= to; d++) inCountry.add(d);
      const yearOf = (d: number) => new Date(d * DAY_MS).getUTCFullYear();
      for (const { stay, from, to } of visits) {
        let worst = 0;
        for (let day = from; day <= to; day++) {
          let used = 0;
          for (const d of inCountry) if (d <= day && (rolling ? d > day - 180 : yearOf(d) === yearOf(day))) used++;
          worst = Math.max(worst, used);
        }
        if (worst > allowed) report(stay, worst);
      }
      continue;
    }

    let start = visits[0].from;
    let end = visits[0].to;
    let last = visits[0].stay;
    const closeVisit = () => end - start + 1 > allowed && report(last, end - start + 1);
    for (const { stay, from, to } of visits.slice(1)) {
      if (from > end + 1) {
        closeVisit();
        [start, end, last] = [from, to, stay];
      } else if (to >= end) {
        [end, last] = [to, stay];
      }
    }
    closeVisit();
  }
  return issues;
}

export const visaIssueTitle = ({ country, days, allowed }: VisaLengthIssue) =>
  allowed === 0 ? `${country} may need a visa before arrival` : `${days} days in ${country} may exceed the ${allowed}-day limit`;

export function visaIssueDetail({ days, allowed, rule, immigration }: VisaLengthIssue): string {
  const period =
    rule === 'rolling_180' ? ' in a rolling 180 days' : rule === 'calendar_year' ? ' in one calendar year' : ' in one visit';
  const basis = immigration.confidence === 'demonstration' ? 'demonstration data' : 'recorded details';
  return `You plan ${days} days${period}, counting arrival and departure days. The visa-free stay recorded is ${allowed} days for ${immigration.passportScope}. This uses ${basis}, so check the official rules before booking. If you have a visa, mark it approved on the stay.`;
}
