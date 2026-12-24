import React, { useMemo, useRef, useState } from 'react';
import { Bookmark, Plus, Upload, X } from 'lucide-react';
import { useNomad } from '../../context/NomadContext';
import { buildBeenList } from '../../utils/beenList';
import { countryId, COUNTRY_NAMES } from '../../utils/countries';
import { todayISO } from '../../utils/stayPlanning';
import { mergeWorldExplorerImport, parseWorldExplorerBackup } from '../../utils/worldExplorerImport';
import { Flag } from '../shared/Flag';
import { CountrySelect, DANGER, Field, HEADING, ICON_BUTTON, INPUT, MUTED, SAGE, STRONG } from '../shared/formParts';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const BeenPanel: React.FC<{ onSelectCountry: (countryId: string) => void }> = ({ onSelectCountry }) => {
  const { state, updateDeviceRecords, saveDestinations, toggleSaveDestination } = useNomad();
  const { visitedPlaces, trips, savedDestinationIds } = state;
  const today = todayISO();
  const been = useMemo(() => buildBeenList(visitedPlaces, trips, today), [visitedPlaces, trips, today]);
  const beenIds = new Set(been.map((c) => c.id));
  const wanted = COUNTRY_NAMES.filter((n) => savedDestinationIds.includes(countryId(n)) && !beenIds.has(countryId(n)));
  const cityCount = been.reduce((n, c) => n + c.cities.length, 0);

  const [country, setCountry] = useState('');
  const [city, setCity] = useState('');
  const [year, setYear] = useState('');
  const [notice, setNotice] = useState<{ text: string; failed?: boolean } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const name = city.trim();
    const existing = been.find((c) => c.id === countryId(country));
    if (name ? existing?.cities.some((c) => c.name.toLowerCase() === name.toLowerCase()) : existing) {
      setNotice({ text: `${name || country} is already on your list.`, failed: true });
      return;
    }
    updateDeviceRecords((r) => ({
      visitedPlaces: [
        ...r.visitedPlaces,
        { id: `been-${crypto.randomUUID()}`, country, city: name, ...(year ? { year: Number(year) } : {}) },
      ],
    }));
    setNotice({ text: `Added ${name ? `${name}, ` : ''}${country}.` });
    setCity('');
    setYear('');
  };

  const remove = (ids: (string | null)[]) =>
    updateDeviceRecords((r) => ({ visitedPlaces: r.visitedPlaces.filter((v) => !ids.includes(v.id)) }));

  const importFile = async (file: File) => {
    try {
      const incoming = parseWorldExplorerBackup(await file.text(), today);
      const added = mergeWorldExplorerImport(state, incoming);
      const newWanted = incoming.wanted.map(countryId).filter((id) => !savedDestinationIds.includes(id));
      const summary = [
        plural(added.visitedPlaces.length, 'place', 'places'),
        plural(newWanted.length, 'country to visit', 'countries to visit'),
        plural(added.contacts.length, 'contact', 'contacts'),
        plural(added.packingTemplates.length, 'packing list', 'packing lists'),
      ].join(', ');
      if (!window.confirm(`Add ${summary} from this World Explorer backup? Nothing you already have is changed.`)) return;
      updateDeviceRecords((r) => {
        const extra = mergeWorldExplorerImport(r, incoming);
        return {
          visitedPlaces: [...r.visitedPlaces, ...extra.visitedPlaces],
          contacts: [...r.contacts, ...extra.contacts],
          packingTemplates: [...r.packingTemplates, ...extra.packingTemplates],
        };
      });
      saveDestinations(newWanted);
      setNotice({ text: `Added ${summary}.` });
    } catch (err) {
      const text = err instanceof SyntaxError ? 'That file could not be read.' : (err as Error).message;
      setNotice({ text, failed: true });
    }
  };

  return (
    <div className="space-y-5">
      <section className="we-card space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className={HEADING}>Places you’ve been</h2>
            <p className={`mt-0.5 font-mono text-xs tabular-nums ${MUTED}`}>
              {plural(been.length, 'country', 'countries')} · {plural(cityCount, 'city', 'cities')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="we-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs"
          >
            <Upload className="h-3.5 w-3.5" strokeWidth={1.5} /> Import from World Explorer
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            aria-label="World Explorer backup file"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void importFile(file);
              e.target.value = '';
            }}
          />
        </div>
        <form onSubmit={add} className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[1fr_1fr_7rem_auto]">
          <Field label="Country" className="col-span-2 sm:col-span-1">
            <CountrySelect required value={country} onChange={setCountry} emptyLabel="Choose a country" />
          </Field>
          <Field label="City (optional)">
            <input value={city} maxLength={100} onChange={(e) => setCity(e.target.value)} className={INPUT} />
          </Field>
          <Field label="Year (optional)">
            <input
              type="number"
              min={1900}
              max={Number(today.slice(0, 4))}
              value={year}
              onChange={(e) => setYear(e.target.value)}
              className={`${INPUT} font-mono tabular-nums`}
            />
          </Field>
          <button type="submit" className="we-btn-primary col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs sm:col-span-1">
            <Plus className="h-3.5 w-3.5" strokeWidth={1.5} /> Add
          </button>
        </form>
        <p role="status" className={`text-xs ${notice?.failed ? DANGER : SAGE}`}>
          {notice?.text}
        </p>
        <p className={`text-[11px] ${MUTED}`}>
          Stays on your trips are added once they start. This list stays on this device and in your backups. It is not
          sent to Cloud Sync.
        </p>
      </section>

      {been.length === 0 ? (
        <p className={`we-card p-6 text-center text-sm ${MUTED}`}>Nowhere yet. Add the first country you’ve visited.</p>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {been.map((c) => {
            const removable = [c.recordId, ...c.cities.map((x) => x.recordId)].filter(Boolean);
            return (
              <li key={c.id} className="we-card p-4">
                <div className="flex items-center gap-3">
                  <Flag country={c.name} className="h-7 w-[42px]" />
                  <button
                    type="button"
                    onClick={() => onSelectCountry(c.id)}
                    className={`min-w-0 flex-1 text-left font-display text-sm font-bold hover:underline ${STRONG}`}
                  >
                    {c.name}
                  </button>
                  {c.year && <span className={`font-mono text-xs tabular-nums ${MUTED}`}>{c.year}</span>}
                  {removable.length > 0 && (
                    <button
                      type="button"
                      aria-label={`Remove ${c.name}`}
                      onClick={() => {
                        if (removable.length === 1 || window.confirm(`Remove ${c.name} and the cities you added there?`)) {
                          remove(removable);
                        }
                      }}
                      className={ICON_BUTTON}
                    >
                      <X className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </button>
                  )}
                </div>
                {c.cities.length > 0 && (
                  <ul className="mt-3 flex flex-wrap gap-1.5">
                    {c.cities.map((x) => (
                      <li key={x.recordId ?? x.name} className="we-chip-neutral inline-flex items-center gap-1 px-2.5 py-1 text-xs">
                        {x.name}
                        {x.year && <span className="font-mono tabular-nums opacity-70">{x.year}</span>}
                        {x.recordId && (
                          <button type="button" aria-label={`Remove ${x.name}`} onClick={() => remove([x.recordId])}>
                            <X className="h-3 w-3" strokeWidth={1.5} />
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {c.fromTrip && <p className={`mt-2 text-[11px] ${MUTED}`}>From your trips</p>}
              </li>
            );
          })}
        </ul>
      )}

      <section className="we-card space-y-3 p-4 sm:p-5">
        <h2 className={HEADING}>Want to go ({wanted.length})</h2>
        {wanted.length === 0 ? (
          <p className={`text-xs ${MUTED}`}>Save a country in the Countries tab and it appears here until you’ve been.</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {wanted.map((name) => (
              <li key={name} className="we-chip-neutral inline-flex items-center gap-2 px-3 py-1.5 text-xs">
                <Flag country={name} />
                <button type="button" onClick={() => onSelectCountry(countryId(name))} className="hover:underline">
                  {name}
                </button>
                <button type="button" aria-label={`Unsave ${name}`} onClick={() => toggleSaveDestination(countryId(name))}>
                  <Bookmark className={`h-3.5 w-3.5 fill-current ${SAGE}`} strokeWidth={1.5} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
