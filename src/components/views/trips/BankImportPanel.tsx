import React, { useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { useNomad } from '../../../context/NomadContext';
import type { Trip } from '../../../types/nomad';
import { parseBankCsv, toExpenses, type BankImport } from '../../../utils/bankImport';
import { formatMoney } from '../../../utils/budgetEngine';
import { DANGER, MUTED, SAGE, STRONG, WARNING } from '../../shared/formParts';

export const BankImportPanel: React.FC<{ trip: Trip }> = ({ trip }) => {
  const { upsertTrip, cloudSync } = useNomad();
  const fileRef = useRef<HTMLInputElement>(null);
  const [found, setFound] = useState<BankImport | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState<{ text: string; failed?: boolean } | null>(null);

  const read = async (file: File) => {
    setNotice(null);
    setFound(null);
    try {
      const result = parseBankCsv(await file.text(), trip);
      setFound(result);
      setChosen(new Set(result.transactions.filter((t) => !t.duplicate).map((t) => t.id)));
    } catch (err) {
      setNotice({ text: (err as Error).message, failed: true });
    }
  };

  const add = () => {
    if (!found) return;
    const picked = found.transactions.filter((t) => chosen.has(t.id));
    upsertTrip({ ...trip, expenses: [...trip.expenses, ...toExpenses(picked, trip)] });
    setNotice({ text: `Added ${picked.length} ${picked.length === 1 ? 'expense' : 'expenses'}.` });
    setFound(null);
  };

  return (
    <section className="we-card space-y-3 p-5 lg:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className={`font-display text-base font-bold ${STRONG}`}>Import from your bank</h3>
          <p className={`mt-0.5 text-xs ${MUTED}`}>
            Choose a CSV statement from Monzo, Revolut or Wise. The file is read on this device and not kept.
          </p>
        </div>
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="we-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs"
        >
          <Upload className="h-3.5 w-3.5" strokeWidth={1.5} /> Choose statement
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".csv,text/csv"
          aria-label="Bank statement"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void read(file);
            e.target.value = '';
          }}
        />
      </div>
      <p role="status" className={`text-xs ${notice?.failed ? DANGER : SAGE}`}>
        {notice?.text}
      </p>
      {found && (
        <>
          <p className={`text-xs ${MUTED}`}>
            {found.transactions.length} {found.bank} {found.transactions.length === 1 ? 'payment' : 'payments'} during this trip.
            {found.outsideTrip > 0 && ` ${found.outsideTrip} outside its dates left out.`}
          </p>
          {found.unsupported.length > 0 && (
            <p className={`text-xs ${WARNING}`}>
              Payments in {found.unsupported.join(', ')} were left out, because NomadHQ has no rate for them.
            </p>
          )}
          {found.transactions.length > 0 && (
            <ul className="max-h-96 divide-y divide-[#E2DDD5] overflow-y-auto dark:divide-[#332F2A]">
              {found.transactions.map((t) => (
                <li key={t.id}>
                  <label className="flex cursor-pointer items-center gap-3 py-2 text-xs">
                    <input
                      type="checkbox"
                      checked={chosen.has(t.id)}
                      onChange={() =>
                        setChosen((prev) => {
                          const next = new Set(prev);
                          if (!next.delete(t.id)) next.add(t.id);
                          return next;
                        })
                      }
                      className="h-4 w-4 shrink-0 accent-[#2F5D50]"
                    />
                    <span className="min-w-0 flex-1">
                      <span className={`block break-words font-semibold ${STRONG}`}>{t.description}</span>
                      <span className={MUTED}>
                        <span className="font-mono tabular-nums">{t.date}</span> · {t.category}
                        {t.duplicate && <span className={WARNING}> · May already be logged</span>}
                      </span>
                    </span>
                    <span className={`font-mono font-semibold tabular-nums ${STRONG}`}>{formatMoney(t.amount, t.currency, 2)}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setFound(null)} className="we-btn-secondary px-3.5 py-2 text-xs">
              Cancel
            </button>
            <button type="button" onClick={add} disabled={chosen.size === 0} className="we-btn-primary px-4 py-2 text-xs disabled:opacity-60">
              Add {chosen.size} {chosen.size === 1 ? 'expense' : 'expenses'}
            </button>
          </div>
        </>
      )}
      {cloudSync.syncEnabled && (
        <p className={`text-[11px] ${MUTED}`}>Expenses you add are part of the trip, so Cloud Sync includes them.</p>
      )}
    </section>
  );
};
