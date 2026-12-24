import type { CurrencyCode, ExpenseItem, Trip } from '../types/nomad';
import { CURRENCY_SYMBOLS } from './budgetEngine';

export type BankName = 'Monzo' | 'Revolut' | 'Wise';

export interface BankTransaction {
  id: string;
  date: string;
  description: string;
  amount: number;
  currency: CurrencyCode;
  category: string;
  /** Same day, amount and currency as an expense already on the trip. */
  duplicate: boolean;
}

export interface BankImport {
  bank: BankName;
  transactions: BankTransaction[];
  outsideTrip: number;
  /** Currencies in the file that the planner cannot convert. */
  unsupported: string[];
}

const CATEGORY_WORDS: [string, RegExp][] = [
  ['Accommodation', /\b(hotels?|hostels?|airbnb|booking\.com|agoda|resort|motel|guesthouse|accommodation)\b/],
  ['Coworking', /\b(cowork\w*|co-working|wework)\b/],
  ['Gym', /\b(gym|fitness|crossfit|yoga)\b/],
  ['Visa / Insurance', /\b(visa fee|e-?visa|immigration|embassy|insurance|safetywing)\b/],
  ['Flights / Transport', /\b(uber|grab|bolt|taxi|trains?|rail\w*|bus|metro|ferry|fuel|petrol|transport|air ?lines?|airways|flights?|ryanair|easyjet|wizz ?air|airasia|gojek)\b/],
  ['Food & Dining', /\b(restaurante?|cafe|café|coffee|bar|pub|pizza|burger|sushi|starbucks|mcdonald'?s|kfc|food|eating[_ ]out|groceries|supermarket|7-eleven|bakery|deliveroo)\b/],
];

const categorise = (text: string) => CATEGORY_WORDS.find(([, words]) => words.test(text.toLowerCase()))?.[0] ?? 'Other';

/** Handles quoted fields containing commas, quotes and line breaks. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',' || c === '\n') {
      row.push(field.trim());
      field = '';
      if (c === '\n') {
        rows.push(row);
        row = [];
      }
    } else field += c;
  }
  rows.push([...row, field.trim()]);
  return rows.filter((r) => r.some(Boolean));
}

/** These are UK exports, so 03/06/2027 is 3 June. */
function toISODate(text: string): string {
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  const [, day, month, year] = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/.exec(text) ?? [];
  return year ? `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}` : '';
}

const toAmount = (text: string) => (text ? Number(text.replace(/[^0-9.-]/g, '')) : NaN);

function detectBank(headers: string[]): BankName | null {
  const has = (...names: string[]) => names.every((n) => headers.includes(n));
  if (has('completed date', 'state', 'amount', 'currency')) return 'Revolut';
  if (has('date', 'local amount', 'local currency', 'amount')) return 'Monzo';
  if (has('transferwise id', 'date', 'amount', 'currency') || has('wise id', 'date', 'amount', 'currency')) return 'Wise';
  return null;
}

const OWN_MONEY: Record<BankName, RegExp> = {
  Monzo: /pot transfer|faster payment|bacs|monzo-to-monzo/,
  Revolut: /top-?up|transfer|exchange/,
  Wise: /converted|conversion|topped up|added money|sent money|transfer/,
};

/** Reads card spending during a trip. Money received, refunds, failed payments and transfers are left out. */
export function parseBankCsv(text: string, trip: Trip): BankImport {
  const [head = [], ...rows] = parseCsv(text.replace(/^\uFEFF/, ''));
  const headers = head.map((h) => h.toLowerCase());
  const bank = detectBank(headers);
  if (!bank) throw new Error('This is not a CSV statement from Monzo, Revolut or Wise.');

  const from = trip.stays.map((s) => s.arrivalDate).sort()[0];
  const to = trip.stays.map((s) => s.departureDate).sort().at(-1);
  const result: BankImport = { bank, transactions: [], outsideTrip: 0, unsupported: [] };
  const remaining = [...trip.expenses]; // each expense explains only one matching transaction

  rows.forEach((row, index) => {
    const get = (name: string) => row[headers.indexOf(name)] ?? '';
    const spent = toAmount(get('amount'));
    if (!(spent < 0)) return;
    if (OWN_MONEY[bank].test(get(bank === 'Wise' ? 'description' : 'type').toLowerCase())) return;
    if (bank === 'Revolut' && get('state').toUpperCase() !== 'COMPLETED') return;

    const date = toISODate(bank === 'Revolut' ? get('started date') || get('completed date') : get('date'));
    if (!date) return;
    if (!from || !to || date < from || date > to) {
      result.outsideTrip++;
      return;
    }
    // Monzo also records what was paid in the local currency
    const localAmount = toAmount(get('local amount'));
    const useLocal = bank === 'Monzo' && localAmount < 0 && get('local currency').toUpperCase() in CURRENCY_SYMBOLS;
    const currency = (useLocal ? get('local currency') : get('currency') || 'GBP').toUpperCase();
    if (!(currency in CURRENCY_SYMBOLS)) {
      if (!result.unsupported.includes(currency)) result.unsupported.push(currency);
      return;
    }
    const fee = bank === 'Revolut' ? toAmount(get('fee')) || 0 : 0;
    const amount = Math.round((Math.abs(useLocal ? localAmount : spent) + fee) * 100) / 100;
    const description = (get('merchant') || get('name') || get('description') || 'Card payment').slice(0, 200);
    const match = remaining.findIndex((e) => e.date === date && e.currency === currency && Math.abs(e.amount - amount) < 0.005);
    if (match >= 0) remaining.splice(match, 1);
    result.transactions.push({
      id: String(index),
      date,
      description,
      amount,
      currency: currency as CurrencyCode,
      category: categorise(`${description} ${get('category')}`),
      duplicate: match >= 0,
    });
  });
  return result;
}

/** Links each expense to the stay it falls in. */
export function toExpenses(transactions: BankTransaction[], trip: Trip): ExpenseItem[] {
  return transactions.map(({ date, description, amount, currency, category }) => ({
    id: `exp-${crypto.randomUUID()}`,
    stayId: (trip.stays.find((s) => s.arrivalDate <= date && date <= s.departureDate) ?? trip.stays[0])?.id ?? '',
    category,
    description,
    amount,
    currency,
    date,
  }));
}
