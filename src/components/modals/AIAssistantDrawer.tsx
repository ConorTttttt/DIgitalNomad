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
      className="fixed inset-0 z-50 flex justify-end bg-[#161513]/55 backdrop-blur-xs"
    >
      <div className="flex h-full w-full max-w-md flex-col border-l border-[#E2DDD5] bg-white shadow-2xl dark:border-[#332F2A] dark:bg-[#201E1B]">
        <div className="flex items-center justify-between border-b border-[#E2DDD5] px-5 py-4 dark:border-[#332F2A]">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#2F5D50] dark:text-[#52947E]" strokeWidth={1.5} />
            <div>
              <h2 className="font-display text-sm font-bold text-[#1C1917] dark:text-[#F5F2EB]">
                Planning Assistant (Optional)
              </h2>
              <p className="text-[11px] text-[#57534E] dark:text-[#A8A29E]">
                Grounded in your local NomadHQ data · Preview before saving
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Planning Assistant"
            className="rounded-[10px] p-2 text-[#57534E] hover:bg-[#EFECE6] transition-colors duration-150 dark:text-[#A8A29E] dark:hover:bg-[#2A2723]"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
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
                className="rounded-xl border border-[#E2DDD5] bg-[#F7F5F0] px-3 py-1.5 text-left text-xs text-[#1C1917] hover:border-[#2F5D50] hover:text-[#2F5D50] transition-colors duration-150 dark:border-[#332F2A] dark:bg-[#2A2723] dark:text-[#F5F2EB] dark:hover:border-[#52947E] dark:hover:text-[#52947E]"
              >
                {q}
              </button>
            ))}
          </div>

          {messages.map((m) => (
            <div
              key={m.id}
              className={`rounded-2xl p-3.5 text-sm leading-relaxed ${
                m.role === 'user'
                  ? 'ml-8 bg-[#2F5D50] text-white dark:bg-[#52947E] dark:text-[#161513]'
                  : m.role === 'error'
                    ? 'border border-[#B45309]/25 bg-[#B45309]/8 text-[#1C1917] dark:border-[#F59E0B]/30 dark:bg-[#F59E0B]/10 dark:text-[#F5F2EB]'
                    : 'mr-4 border border-[#E2DDD5] bg-[#F7F5F0] text-[#1C1917] dark:border-[#332F2A] dark:bg-[#161513] dark:text-[#F5F2EB]'
              }`}
            >
              <p className="whitespace-pre-wrap">{m.text}</p>
              {m.cautionNotice && (
                <div className="mt-2.5 flex items-start gap-1.5 rounded-xl border border-[#B45309]/25 bg-[#B45309]/8 p-2.5 text-xs text-[#1C1917] dark:border-[#F59E0B]/30 dark:bg-[#F59E0B]/10 dark:text-[#F5F2EB]">
                  <AlertCircle
                    className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[#B45309] dark:text-[#F59E0B]"
                    strokeWidth={1.5}
                  />
                  <span>{m.cautionNotice}</span>
                </div>
              )}
              {m.proposedPlace && (
                <div className="mt-3 rounded-xl border border-[#2F5D50]/30 bg-white p-3 text-xs dark:border-[#52947E]/35 dark:bg-[#201E1B]">
                  <p className="font-display font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
                    Preview suggested place: {m.proposedPlace.name}
                  </p>
                  <p className="mt-0.5 text-[#57534E] dark:text-[#A8A29E]">
                    {m.proposedPlace.category || 'custom'} · {m.proposedPlace.city || 'Unknown'}
                    {m.proposedPlace.price ? (
                      <span className="font-mono tabular-nums">
                        {' '}
                        · {m.proposedPlace.price} {m.proposedPlace.currency || ''}
                      </span>
                    ) : (
                      ''
                    )}
                  </p>
                  {m.confirmed ? (
                    <span className="mt-2 inline-flex items-center gap-1 font-medium text-[#2F5D50] dark:text-[#52947E]">
                      <Check className="h-3.5 w-3.5" strokeWidth={1.5} /> Saved to your places
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => confirmProposedPlace(m.id, m.proposedPlace!)}
                      className="we-btn-primary mt-2 inline-flex items-center gap-1 px-3 py-1.5 text-xs"
                    >
                      Confirm &amp; Save Place
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}

          {loading && (
            <p className="text-xs text-[#57534E] dark:text-[#A8A29E]">
              Reviewing your NomadHQ workspace…
            </p>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendPrompt(input);
          }}
          className="border-t border-[#E2DDD5] p-3 dark:border-[#332F2A]"
        >
          <div className="flex gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about destinations, budgets, hours…"
              aria-label="Ask the planning assistant"
              className="we-input flex-1 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Send question"
              className="we-btn-primary inline-flex items-center justify-center px-3.5 py-2 disabled:opacity-50"
            >
              <Send className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
