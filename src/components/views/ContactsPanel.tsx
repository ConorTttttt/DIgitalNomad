import React, { useState } from 'react';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useNomad } from '../../context/NomadContext';
import type { Contact } from '../../types/nomad';
import { countryId } from '../../utils/countries';
import { Flag } from '../shared/Flag';
import { CountrySelect, Dialog, Field, ICON_BUTTON, INPUT, MUTED, STRONG } from '../shared/formParts';

const newContact = (metCountry = ''): Contact => ({
  id: `contact-${crypto.randomUUID()}`,
  name: '',
  emoji: '',
  nationality: '',
  metCountry,
  metCity: '',
  livesInCountry: '',
  livesInCity: '',
  notes: '',
});

const place = (city: string, country: string) => [city, country].filter(Boolean).join(', ');

const ContactForm: React.FC<{ contact: Contact; isNew: boolean; onClose: () => void }> = ({ contact, isNew, onClose }) => {
  const { updateDeviceRecords } = useNomad();
  const [draft, setDraft] = useState(contact);
  const set = (change: Partial<Contact>) => setDraft((d) => ({ ...d, ...change }));
  const text = (key: 'name' | 'emoji' | 'metCity' | 'livesInCity', maxLength = 200) => (
    <input value={draft[key]} maxLength={maxLength} required={key === 'name'} onChange={(e) => set({ [key]: e.target.value })} className={INPUT} />
  );

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const saved = { ...draft, name: draft.name.trim(), notes: draft.notes.trim() };
    if (!saved.name) return;
    updateDeviceRecords((r) => ({ contacts: [...r.contacts.filter((c) => c.id !== saved.id), saved] }));
    onClose();
  };

  return (
    <Dialog title={isNew ? 'Add contact' : `Edit ${contact.name}`} onClose={onClose}>
      <form onSubmit={save} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Name">{text('name')}</Field>
        <Field label="Emoji (optional)">{text('emoji', 16)}</Field>
        <Field label="Nationality" className="sm:col-span-2">
          <CountrySelect value={draft.nationality} onChange={(nationality) => set({ nationality })} />
        </Field>
        <Field label="Met in (country)">
          <CountrySelect value={draft.metCountry} onChange={(metCountry) => set({ metCountry })} />
        </Field>
        <Field label="Met in (city)">{text('metCity')}</Field>
        <Field label="Lives in (country)">
          <CountrySelect value={draft.livesInCountry} onChange={(livesInCountry) => set({ livesInCountry })} />
        </Field>
        <Field label="Lives in (city)">{text('livesInCity')}</Field>
        <Field label="Notes" className="sm:col-span-2">
          <textarea rows={3} maxLength={5000} value={draft.notes} onChange={(e) => set({ notes: e.target.value })} className={INPUT} />
        </Field>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <button type="button" onClick={onClose} className="we-btn-secondary px-3.5 py-2 text-xs">
            Cancel
          </button>
          <button type="submit" className="we-btn-primary px-4 py-2 text-xs">
            Save contact
          </button>
        </div>
      </form>
    </Dialog>
  );
};

/** All contacts, or with `country` only those met or living there. */
export const ContactsPanel: React.FC<{ country?: string }> = ({ country }) => {
  const { state, updateDeviceRecords } = useNomad();
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Contact | null>(null);

  const q = search.trim().toLowerCase();
  const inCountry = (name: string) => name !== '' && country !== undefined && countryId(name) === countryId(country);
  const contacts = state.contacts
    .filter((c) => country === undefined || inCountry(c.metCountry) || inCountry(c.livesInCountry))
    .filter((c) => Object.entries(c).some(([key, value]) => key !== 'id' && value.toLowerCase().includes(q)))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        {country === undefined && (
          <div className="relative min-w-0 flex-1">
            <Search className={`pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 ${MUTED}`} strokeWidth={1.5} />
            <input
              type="search"
              aria-label="Search contacts"
              placeholder="Search by name, place or notes"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="we-input w-full py-2 pl-9 pr-3 text-sm"
            />
          </div>
        )}
        <button
          type="button"
          onClick={() => setEditing(newContact(country))}
          className={`${country === undefined ? 'we-btn-primary' : 'we-btn-secondary'} inline-flex items-center gap-1.5 px-3.5 py-2 text-xs`}
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={1.5} /> Add contact
        </button>
      </div>

      {contacts.length === 0 ? (
        country === undefined && (
          <p className={`we-card p-6 text-center text-sm ${MUTED}`}>
            {q ? 'No contacts match that search.' : 'No contacts yet. Add someone you met on the road.'}
          </p>
        )
      ) : (
        <ul className={`grid grid-cols-1 gap-3 ${country === undefined ? 'sm:grid-cols-2 lg:grid-cols-3' : ''}`}>
          {contacts.map((c) => (
            <li key={c.id} className="we-card p-4">
              <div className="flex items-start gap-3">
                <span aria-hidden className="we-chip-sage flex h-9 w-9 shrink-0 items-center justify-center text-base font-semibold">
                  {c.emoji || c.name.slice(0, 1).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className={`break-words font-display text-sm font-bold ${STRONG}`}>{c.name}</h3>
                  {c.nationality && (
                    <p className={`mt-1 flex items-center gap-1.5 text-xs ${MUTED}`}>
                      <Flag country={c.nationality} /> From {c.nationality}
                    </p>
                  )}
                </div>
                <button type="button" aria-label={`Edit ${c.name}`} onClick={() => setEditing(c)} className={ICON_BUTTON}>
                  <Pencil className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${c.name}`}
                  onClick={() => {
                    if (window.confirm(`Delete ${c.name} from your contacts?`)) {
                      updateDeviceRecords((r) => ({ contacts: r.contacts.filter((x) => x.id !== c.id) }));
                    }
                  }}
                  className={ICON_BUTTON}
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
              </div>
              <dl className={`mt-3 space-y-1 text-xs ${MUTED}`}>
                {(
                  [
                    ['Met in', c.metCity, c.metCountry],
                    ['Lives in', c.livesInCity, c.livesInCountry],
                  ] as const
                ).map(
                  ([label, city, where]) =>
                    (city || where) && (
                      <div key={label} className="flex items-center gap-1.5">
                        <dt>{label}</dt>
                        <dd className={`flex items-center gap-1.5 ${STRONG}`}>
                          {where && <Flag country={where} />}
                          {place(city, where)}
                        </dd>
                      </div>
                    )
                )}
              </dl>
              {c.notes && <p className={`mt-2 whitespace-pre-wrap break-words text-xs ${MUTED}`}>{c.notes}</p>}
            </li>
          ))}
        </ul>
      )}
      {country === undefined && (
        <p className={`text-[11px] ${MUTED}`}>
          Contacts stay on this device and in your backups. They are not sent to Cloud Sync or the AI assistant.
        </p>
      )}

      {editing && (
        <ContactForm
          contact={editing}
          isNew={!state.contacts.some((c) => c.id === editing.id)}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
};
