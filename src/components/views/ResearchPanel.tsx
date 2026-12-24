import React, { useMemo, useState } from 'react';
import { ExternalLink, Pencil, Trash2 } from 'lucide-react';
import { useNomad } from '../../context/NomadContext';
import type { ResearchItem } from '../../types/nomad';
import { buildCountries, countryId } from '../../utils/countries';
import { isSafeHttpUrl } from '../../utils/linkParser';
import { newResearchItem, parseResearchText } from '../../utils/research';

const CARD = 'we-card';
const FIELD =
  'mt-1 w-full we-input px-3 py-2 text-sm font-normal';
const LABEL = 'block text-xs font-semibold text-[#1C1917] dark:text-[#F5F2EB]';
const PRIMARY = 'we-btn-primary px-3.5 py-2 text-xs';
const SECONDARY =
  'we-btn-secondary px-3.5 py-2 text-xs font-semibold';

type Location = Pick<ResearchItem, 'country' | 'destinationId'>;

/** Paste box that files new items under the given country or city, or in the inbox. */
export const AddResearch: React.FC<Partial<Location>> = ({ country = '', destinationId = '' }) => {
  const { upsertResearchItem } = useNomad();
  const [text, setText] = useState('');

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const parsed = parseResearchText(text);
        if (!parsed.title) return;
        // Longer thoughts keep their full text in the notes
        const notes = text.trim().length > 300 ? text.trim().slice(0, 5000) : '';
        upsertResearchItem(newResearchItem({ ...parsed, notes, country, destinationId }));
        setText('');
      }}
      className="flex items-end gap-2"
    >
      <label className={`${LABEL} flex-1`}>
        Add a link or idea
        <input
          value={text}
          maxLength={5000}
          onChange={(e) => setText(e.target.value)}
          placeholder="Paste an article, video or thread, or type a thought…"
          className={FIELD}
        />
      </label>
      <button type="submit" className={PRIMARY}>
        Add
      </button>
    </form>
  );
};

export const ResearchList: React.FC<{ items: ResearchItem[] }> = ({ items }) => {
  const { allDestinations, deleteResearchItem } = useNomad();
  const [editingId, setEditingId] = useState<string | null>(null);

  return (
    <ul className="space-y-2">
      {items.map((item) => {
        if (item.id === editingId) {
          return (
            <li key={item.id}>
              <EditResearch item={item} onClose={() => setEditingId(null)} />
            </li>
          );
        }
        const city = allDestinations.find((d) => d.id === item.destinationId)?.city;
        return (
          <li key={item.id} className={`${CARD} flex items-start justify-between gap-3 p-3`}>
            <div className="min-w-0 text-xs text-[#57534E] dark:text-[#A8A29E]">
              {isSafeHttpUrl(item.url) ? (
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="break-words text-sm font-semibold text-[#2F5D50] hover:underline dark:text-[#52947E]"
                >
                  {item.title} <ExternalLink aria-hidden className="inline h-3 w-3" />
                </a>
              ) : (
                <p className="break-words text-sm font-semibold text-[#1C1917] dark:text-white">{item.title}</p>
              )}
              {item.notes && <p className="mt-0.5 whitespace-pre-wrap break-words">{item.notes}</p>}
              <p className="mt-1 text-[#57534E] dark:text-[#A8A29E]">
                {[city, item.country].filter(Boolean).join(', ') || 'Not sorted'} · Added{' '}
                {new Date(item.addedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
              </p>
            </div>
            <div className="flex shrink-0 gap-1">
              <button
                type="button"
                onClick={() => setEditingId(item.id)}
                className="inline-flex items-center gap-1 rounded p-1.5 text-xs font-semibold text-[#2F5D50] hover:underline dark:text-[#52947E]"
              >
                <Pencil className="h-3.5 w-3.5" /> {item.country ? 'Edit' : 'Sort'}
                <span className="sr-only">{item.title}</span>
              </button>
              <button
                type="button"
                aria-label={`Delete ${item.title}`}
                onClick={() => {
                  if (window.confirm(`Delete “${item.title}”?`)) deleteResearchItem(item.id);
                }}
                className="rounded p-1.5 text-[#57534E] hover:text-[#B91C1C]"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
};

const EditResearch: React.FC<{ item: ResearchItem; onClose: () => void }> = ({ item, onClose }) => {
  const { state, allDestinations, upsertResearchItem } = useNomad();
  const [draft, setDraft] = useState(item);
  const [error, setError] = useState('');
  const countries = useMemo(() => buildCountries(state, allDestinations), [state, allDestinations]);
  const country = draft.country ? countries.find((c) => c.id === countryId(draft.country)) : undefined;
  const set = (patch: Partial<ResearchItem>) => setDraft({ ...draft, ...patch });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const url = draft.url.trim();
        if (!draft.title.trim()) return setError('Enter a title.');
        if (url && !isSafeHttpUrl(url)) return setError('Links must start with http:// or https://');
        upsertResearchItem({ ...draft, title: draft.title.trim(), url: url && new URL(url).href });
        onClose();
      }}
      className={`${CARD} space-y-3 p-4`}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className={LABEL}>
          Title
          <input autoFocus maxLength={300} value={draft.title} onChange={(e) => set({ title: e.target.value })} className={FIELD} />
        </label>
        <label className={LABEL}>
          Link (optional)
          <input maxLength={2000} value={draft.url} onChange={(e) => set({ url: e.target.value })} className={FIELD} />
        </label>
        <label className={LABEL}>
          Country
          <select
            value={country?.name ?? ''}
            onChange={(e) => set({ country: e.target.value, destinationId: '' })}
            className={FIELD}
          >
            <option value="">Not sorted</option>
            {countries.map((c) => (
              <option key={c.id}>{c.name}</option>
            ))}
          </select>
        </label>
        <label className={LABEL}>
          City or area
          <select
            disabled={!country?.cities.length}
            value={draft.destinationId}
            onChange={(e) => set({ destinationId: e.target.value })}
            className={`${FIELD} disabled:opacity-60`}
          >
            <option value="">Whole country</option>
            {country?.cities.map((d) => (
              <option key={d.id} value={d.id}>
                {d.city}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className={LABEL}>
        Notes
        <textarea rows={3} maxLength={5000} value={draft.notes} onChange={(e) => set({ notes: e.target.value })} className={FIELD} />
      </label>
      {error && (
        <p role="alert" className="text-xs text-[#B91C1C] dark:text-[#EF4444]">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" className={PRIMARY}>
          Save
        </button>
        <button type="button" onClick={onClose} className={SECONDARY}>
          Cancel
        </button>
      </div>
    </form>
  );
};

/** Everything saved for research, with unsorted items first. */
export const ResearchInbox: React.FC = () => {
  const { state } = useNomad();
  const [search, setSearch] = useState('');
  const q = search.trim().toLowerCase();
  const items = state.researchItems.filter(
    (r) => !q || `${r.title} ${r.notes} ${r.country} ${r.url}`.toLowerCase().includes(q)
  );
  const unsorted = items.filter((r) => !r.country);
  const sorted = items.filter((r) => r.country);
  const heading = 'text-sm font-bold text-[#1C1917] dark:text-white';

  return (
    <div className="space-y-5">
      <div className={`${CARD} p-4`}>
        <AddResearch />
      </div>
      {state.researchItems.length === 0 ? (
        <p className={`${CARD} p-8 text-center text-sm text-[#57534E] dark:text-[#A8A29E]`}>
          Nothing saved yet. Add anything that catches your eye, then sort it into a country when you’re ready.
        </p>
      ) : (
        <>
          <input
            type="search"
            aria-label="Search research"
            placeholder="Search your research…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={FIELD}
          />
          {items.length === 0 && <p className="text-sm text-[#57534E] dark:text-[#A8A29E]">Nothing matches “{search}”.</p>}
          {unsorted.length > 0 && (
            <section className="space-y-2">
              <h2 className={heading}>To sort ({unsorted.length})</h2>
              <ResearchList items={unsorted} />
            </section>
          )}
          {sorted.length > 0 && (
            <section className="space-y-2">
              <h2 className={heading}>Sorted ({sorted.length})</h2>
              <ResearchList items={sorted} />
            </section>
          )}
        </>
      )}
    </div>
  );
};
