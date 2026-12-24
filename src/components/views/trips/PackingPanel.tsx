import React, { useState } from 'react';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { useNomad } from '../../../context/NomadContext';
import type { PackingItem, PackingList } from '../../../types/nomad';
import { Field, HEADING, ICON_BUTTON, INPUT, MUTED, STRONG } from '../../shared/formParts';

const STARTER: Pick<PackingList, 'name' | 'items'> = {
  name: 'Remote work basics',
  items: ['Passport', 'Laptop and charger', 'Phone and charger', 'Travel adaptor', 'Headphones', 'Power bank', 'Bank cards', 'Insurance details', 'Medication'].map(
    (label) => ({ id: label, label, quantity: 1, packed: false })
  ),
};

/** Fresh, unpacked copies of the items not already in the list. */
const newItems = (from: PackingItem[], have: PackingItem[]): PackingItem[] => {
  const labels = new Set(have.map((i) => i.label.toLowerCase()));
  return from
    .filter((i) => !labels.has(i.label.toLowerCase()))
    .map((i) => ({ ...i, id: `item-${crypto.randomUUID()}`, packed: false }));
};

export const PackingPanel: React.FC = () => {
  const { state, updateDeviceRecords } = useNomad();
  const { trips, packingLists, packingTemplates } = state;
  const [tripId, setTripId] = useState((trips.find((t) => !t.isDemonstration) ?? trips[0])?.id ?? '');
  const [label, setLabel] = useState('');
  const [templateName, setTemplateName] = useState('');
  const trip = trips.find((t) => t.id === tripId) ?? trips[0];

  if (!trip) {
    return <p className={`we-card p-6 text-center text-sm ${MUTED}`}>Create a trip first, then pack for it here.</p>;
  }
  const items = packingLists.find((l) => l.id === trip.id)?.items ?? [];
  const packed = items.filter((i) => i.packed).length;

  const edit = (change: (items: PackingItem[]) => PackingItem[]) =>
    updateDeviceRecords((r) => {
      const current = r.packingLists.find((l) => l.id === trip.id);
      return {
        packingLists: [
          ...r.packingLists.filter((l) => l.id !== trip.id),
          { id: trip.id, name: trip.name, items: change(current?.items ?? []) },
        ],
      };
    });
  const editItem = (id: string, change: Partial<PackingItem>) =>
    edit((list) => list.map((i) => (i.id === id ? { ...i, ...change } : i)));

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_20rem]">
      <section className="we-card min-w-0 space-y-4 p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <Field label="Packing for" className="min-w-0 flex-1">
            <select value={trip.id} onChange={(e) => setTripId(e.target.value)} className={INPUT}>
              {trips.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </Field>
          <p role="status" className={`font-mono text-xs tabular-nums ${MUTED}`}>
            {packed} of {items.length} packed
          </p>
        </div>
        {items.length > 0 && (
          <div className="we-progress-track">
            <div className="we-progress-fill bg-[#2F5D50] dark:bg-[#52947E]" style={{ width: `${(packed / items.length) * 100}%` }} />
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const name = label.trim();
            if (name) edit((list) => [...list, ...newItems([{ id: '', label: name, quantity: 1, packed: false }], list)]);
            setLabel('');
          }}
          className="flex gap-2"
        >
          <input
            aria-label="Item to pack"
            placeholder="Add an item, e.g. Swimwear"
            value={label}
            maxLength={100}
            onChange={(e) => setLabel(e.target.value)}
            className="we-input min-w-0 flex-1 px-3 py-2 text-sm"
          />
          <button type="submit" className="we-btn-primary px-4 text-xs">
            Add
          </button>
        </form>
        {items.length === 0 ? (
          <p className={`text-xs ${MUTED}`}>Nothing to pack yet. Add items, or start from a reusable list.</p>
        ) : (
          <ul className="divide-y divide-[#E2DDD5] dark:divide-[#332F2A]">
            {items.map((i) => (
              <li key={i.id} className="flex items-center gap-2 py-2">
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    checked={i.packed}
                    onChange={(e) => editItem(i.id, { packed: e.target.checked })}
                    className="h-4 w-4 shrink-0 accent-[#2F5D50]"
                  />
                  <span className={`break-words text-sm ${i.packed ? `line-through ${MUTED}` : STRONG}`}>{i.label}</span>
                </label>
                <button
                  type="button"
                  aria-label={`Fewer ${i.label}`}
                  disabled={i.quantity <= 1}
                  onClick={() => editItem(i.id, { quantity: i.quantity - 1 })}
                  className={`${ICON_BUTTON} disabled:opacity-40`}
                >
                  <Minus className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
                <span className={`w-5 text-center font-mono text-xs tabular-nums ${STRONG}`}>{i.quantity}</span>
                <button
                  type="button"
                  aria-label={`More ${i.label}`}
                  onClick={() => editItem(i.id, { quantity: i.quantity + 1 })}
                  className={ICON_BUTTON}
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
                <button
                  type="button"
                  aria-label={`Remove ${i.label}`}
                  onClick={() => edit((list) => list.filter((x) => x.id !== i.id))}
                  className={ICON_BUTTON}
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <aside className="we-card space-y-4 self-start p-5">
        <h3 className={HEADING}>Reusable lists</h3>
        <ul className="space-y-2">
          {[{ ...STARTER, id: '' }, ...packingTemplates].map((t) => (
            <li key={t.id} className="flex items-center gap-2 text-xs">
              <span className={`min-w-0 flex-1 break-words ${STRONG}`}>
                {t.name} <span className={MUTED}>({t.items.length})</span>
              </span>
              <button
                type="button"
                aria-label={`Add ${t.name} to this trip`}
                onClick={() => edit((list) => [...list, ...newItems(t.items, list)])}
                className="we-btn-secondary px-2.5 py-1.5 text-xs"
              >
                Add
              </button>
              {t.id && (
                <button
                  type="button"
                  aria-label={`Delete ${t.name}`}
                  onClick={() => {
                    if (window.confirm(`Delete the reusable list ${t.name}? Trips you packed with it are kept.`)) {
                      updateDeviceRecords((r) => ({ packingTemplates: r.packingTemplates.filter((x) => x.id !== t.id) }));
                    }
                  }}
                  className={ICON_BUTTON}
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
              )}
            </li>
          ))}
        </ul>
        {items.length > 0 && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const name = templateName.trim();
              if (!name) return;
              updateDeviceRecords((r) => ({
                packingTemplates: [...r.packingTemplates, { id: `packing-${crypto.randomUUID()}`, name, items: newItems(items, []) }],
              }));
              setTemplateName('');
            }}
            className="space-y-2 border-t border-[#E2DDD5] pt-3 dark:border-[#332F2A]"
          >
            <Field label="Save this trip’s items as">
              <input value={templateName} maxLength={100} required placeholder="e.g. Beach trip" onChange={(e) => setTemplateName(e.target.value)} className={INPUT} />
            </Field>
            <button type="submit" className="we-btn-secondary px-3 py-2 text-xs">
              Save reusable list
            </button>
          </form>
        )}
        <p className={`text-[11px] ${MUTED}`}>Packing lists stay on this device and in your backups.</p>
      </aside>
    </div>
  );
};
