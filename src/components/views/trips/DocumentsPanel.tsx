import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useNomad } from '../../../context/NomadContext';
import type { TravelDocumentType } from '../../../types/nomad';
import { documentStatuses, type DocumentStatus } from '../../../utils/beenList';
import { todayISO } from '../../../utils/stayPlanning';
import { Field, HEADING, ICON_BUTTON, INPUT, MUTED, STRONG, WARNING } from '../../shared/formParts';
import { SemanticLabel } from '../../shared/StatusText';

const TYPES: Record<TravelDocumentType, string> = {
  passport: 'Passport',
  visa: 'Visa',
  residence_permit: 'Residence permit',
  insurance: 'Travel insurance',
  other: 'Other',
};
const TONES = { ok: 'green', warning: 'amber', critical: 'red', expired: 'red' } as const;

export const documentStatusLabel = ({ days }: DocumentStatus) =>
  days < 0 ? 'Expired' : days === 0 ? 'Expires today' : `${days} ${days === 1 ? 'day' : 'days'} left`;

export const DocumentsPanel: React.FC = () => {
  const { state, updateDeviceRecords } = useNomad();
  const [type, setType] = useState<TravelDocumentType>('passport');
  const [label, setLabel] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const statuses = documentStatuses(state.travelDocuments, state.trips, todayISO());

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    updateDeviceRecords((r) => ({
      travelDocuments: [
        ...r.travelDocuments,
        { id: `doc-${crypto.randomUUID()}`, type, label: label.trim() || TYPES[type], expiryDate },
      ],
    }));
    setLabel('');
    setExpiryDate('');
  };

  return (
    <section className="we-card space-y-4 p-5">
      <div>
        <h3 className={HEADING}>Document expiry reminders</h3>
        <p className={`mt-0.5 text-xs ${MUTED}`}>
          Only the date is needed. Don’t enter document numbers. Reminders show here and on Home while the app is open.
        </p>
      </div>
      <form onSubmit={add} className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
        <Field label="Document">
          <select value={type} onChange={(e) => setType(e.target.value as TravelDocumentType)} className={INPUT}>
            {Object.entries(TYPES).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Name (optional)">
          <input value={label} maxLength={100} placeholder={TYPES[type]} onChange={(e) => setLabel(e.target.value)} className={INPUT} />
        </Field>
        <Field label="Expiry date">
          <input type="date" required value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} className={`${INPUT} font-mono`} />
        </Field>
        <button type="submit" className="we-btn-primary px-4 py-2.5 text-xs">
          Add reminder
        </button>
      </form>
      {statuses.length > 0 && (
        <ul className="divide-y divide-[#E2DDD5] dark:divide-[#332F2A]">
          {statuses.map((s) => (
            <li key={s.document.id} className="flex items-center gap-3 py-2.5 text-xs">
              <div className="min-w-0 flex-1">
                <p className={`font-semibold ${STRONG}`}>{s.document.label}</p>
                <p className={`font-mono tabular-nums ${MUTED}`}>{s.document.expiryDate}</p>
                {s.tripName && <p className={WARNING}>Expires before the end of {s.tripName}</p>}
              </div>
              <SemanticLabel tone={TONES[s.level]}>{documentStatusLabel(s)}</SemanticLabel>
              <button
                type="button"
                aria-label={`Remove ${s.document.label}`}
                onClick={() =>
                  updateDeviceRecords((r) => ({ travelDocuments: r.travelDocuments.filter((d) => d.id !== s.document.id) }))
                }
                className={ICON_BUTTON}
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className={`text-[11px] ${MUTED}`}>
        Many countries want at least six months left on a passport, so passport reminders start nine months ahead.
        Reminders stay on this device and in your backups.
      </p>
    </section>
  );
};
