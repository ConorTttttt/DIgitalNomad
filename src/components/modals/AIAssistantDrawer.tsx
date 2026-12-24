import React, { useState } from 'react';
import { AlertCircle, Check, Send, Sparkles, X } from 'lucide-react';
import { useNomad } from '../../context/NomadContext';
import type { CurrencyCode, PlaceCategory, SavedPlace } from '../../types/nomad';
import { PLACE_CATEGORY_META } from '../shared/StatusText';

interface ProposedPlace {
  name: string;
  category?: string;
  city?: string;
  country?: string;
  price?: number;
  currency?: string;
  notes?: string;
}

interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant' | 'error';
  text: string;
  cautionNotice?: string;
  proposedPlace?: ProposedPlace;
  confirmed?: boolean;
}

const STARTER_PROMPTS = [
  'Find destinations suitable for UK working hours in March.',
  'Compare Chiang Mai and Da Nang for my £1,500 monthly budget.',
  'Which of my saved coworking spaces are open throughout my working hours?',
  'Identify missing information in my current trip plan.',
];

export const AIAssistantDrawer: React.FC<{ open: boolean; onClose: () => void }> = ({
  open,
  onClose,
}) => {
  const { state, allDestinations, upsertSavedPlace } = useNomad();
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<AssistantMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Ask me to compare destinations, check coworking compatibility against your working hours, review your budget, or extract booking details into a previewed place record. I never overwrite your saved data without confirmation.',
    },
  ]);

  if (!open) return null;

  const sendPrompt = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || loading) return;

    const userMsg: AssistantMessage = { id: `u-${Date.now()}`, role: 'user', text: trimmed };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    const compactContext = {
      preferences: state.preferences,
      savedPlaces: state.savedPlaces.map((p) => ({
        name: p.name,
        category: p.category,
        city: p.city,
        country: p.country,
        price: p.price,
        currency: p.priceCurrency,
        frequency: p.pricingFrequency,
        openingHours: p.openingHours,
        lat: p.coordinatesOrigin === 'google_places_api' ? undefined : p.lat,
        lng: p.coordinatesOrigin === 'google_places_api' ? undefined : p.lng,
        coworkingDetails: p.coworkingDetails,
        accommodationDetails: p.accommodationDetails,
      })),
      lifestylePlans: state.lifestylePlans,
      trips: state.trips,
      sampleDestinations: allDestinations.slice(0, 14).map((d) => ({
        city: d.city,
        country: d.country,
        timeZone: d.timeZone,
        internet: d.internetReliability,
        safety: d.touristSafety,
        remoteWork: d.immigration.remoteWorkingPermission,
        marchClimate: d.monthlyClimate[2]?.status,
        marchReason: d.monthlyClimate[2]?.reason,
        costEstimateGBP: d.costEstimate?.accommodationComfortable,
      })),
    };

    try {
      const res = await fetch('/api/assistant', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-NomadHQ-Client': 'web',
        },
        body: JSON.stringify({ prompt: trimmed, context: compactContext }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'error',
            text: data.error || 'Assistant unavailable.',
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: data.answer,
            cautionNotice: data.cautionNotice,
            proposedPlace: data.proposedPlace,
          },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'error',
          text: 'Could not connect to the NomadHQ server assistant endpoint. NomadHQ’s local-first planning tools continue to work offline.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const confirmProposedPlace = (msgId: string, proposed: ProposedPlace) => {
    const validCat = (
      proposed.category && proposed.category in PLACE_CATEGORY_META ? proposed.category : 'custom'
    ) as PlaceCategory;
    const now = new Date().toISOString();
    const newPlace: SavedPlace = {
      id: `place-ai-${Date.now()}`,
      name: proposed.name,
      category: validCat,
      city: proposed.city || 'Chiang Mai',
      country: proposed.country || 'Thailand',
      providerLinks: [],
      photoUrls: [],
      notes: `${proposed.notes || ''} (Confirmed from AI suggestion — verify independently)`.trim(),
      price: proposed.price,
      priceCurrency: (proposed.currency as CurrencyCode) || state.preferences.preferredCurrency,
      pricingFrequency: 'month',
      datePrices: [],
      tags: ['ai-suggested'],
      source: 'Optional Gemini Assistant (User Confirmed)',
      lastVerifiedDate: now.slice(0, 10),
      priority: 'medium',
      status: 'interested',
      collectionIds: [],
      tripIds: [],
      createdAt: now,
      updatedAt: now,
    };
    upsertSavedPlace(newPlace);
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, confirmed: true } : m))
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Optional AI Planning Assistant"
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-xs"
    >
      <div className="flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#0F172A]">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-teal-600" />
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Planning Assistant (Optional)
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Grounded in your local NomadHQ data · Preview before saving
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Planning Assistant"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {/* Quick starter questions */}
          <div className="flex flex-wrap gap-1.5">
            {STARTER_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => sendPrompt(q)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-left text-xs text-slate-700 hover:border-teal-500 hover:text-teal-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
              >
                {q}
              </button>
            ))}
          </div>

          {messages.map((m) => (
            <div
              key={m.id}
              className={`rounded-xl p-3.5 text-sm leading-relaxed ${
                m.role === 'user'
                  ? 'ml-8 bg-[#0F1E36] text-white dark:bg-teal-700'
                  : m.role === 'error'
                    ? 'border border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200'
                    : 'mr-4 border border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              <p className="whitespace-pre-wrap">{m.text}</p>
              {m.cautionNotice && (
                <div className="mt-2.5 flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50/80 p-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  <span>{m.cautionNotice}</span>
                </div>
              )}
              {m.proposedPlace && (
                <div className="mt-3 rounded-lg border border-teal-200 bg-white p-3 text-xs dark:border-teal-900 dark:bg-slate-950">
                  <p className="font-semibold text-slate-900 dark:text-white">
                    Preview suggested place: {m.proposedPlace.name}
                  </p>
                  <p className="mt-0.5 text-slate-500 dark:text-slate-400">
                    {m.proposedPlace.category || 'custom'} · {m.proposedPlace.city || 'Unknown'}
                    {m.proposedPlace.price ? ` · ${m.proposedPlace.price} ${m.proposedPlace.currency || ''}` : ''}
                  </p>
                  {m.confirmed ? (
                    <span className="mt-2 inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                      <Check className="h-3.5 w-3.5" /> Saved to your places
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => confirmProposedPlace(m.id, m.proposedPlace!)}
                      className="mt-2 inline-flex items-center gap-1 rounded-md bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
                    >
                      Confirm &amp; Save Place
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}

          {loading && (
            <p className="text-xs text-slate-500 dark:text-slate-400">Reviewing your NomadHQ workspace…</p>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendPrompt(input);
          }}
          className="border-t border-slate-200 p-3 dark:border-slate-800"
        >
          <div className="flex gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about destinations, budgets, hours…"
              aria-label="Ask the planning assistant"
              className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Send question"
              className="inline-flex items-center justify-center rounded-lg bg-[#0F1E36] px-3.5 py-2 text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
