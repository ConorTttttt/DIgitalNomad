import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { MapPin, Plus } from 'lucide-react';
import { useNomad } from '../../context/NomadContext';
import type { Destination, PlaceCategory, SavedPlace, VisitFrequency } from '../../types/nomad';
import { formatMoney } from '../../utils/budgetEngine';
import {
  NEARBY_MINUTES,
  summariseCityMap,
  VISIT_FREQUENCIES,
  visitFrequency,
  type StayLocation,
} from '../../utils/cityMap';
import { canPlotPlaceOnOpenStreetMap } from '../../utils/googleMapsIntegration';
import { PlaceEditorModal } from '../modals/PlaceEditorModal';
import { PlanStayModal } from '../modals/PlanStayModal';
import { InteractiveMap } from '../shared/InteractiveMap';
import { PLACE_CATEGORY_META, SemanticLabel } from '../shared/StatusText';
import { CityPlaceSearch } from './CityPlaceSearch';

const MUTED = 'text-[#57534E] dark:text-[#A8A29E]';
const PRIMARY = 'text-[#1C1917] dark:text-[#F5F2EB]';
const SAGE = 'text-[#2F5D50] dark:text-[#52947E]';
const HEADING = `font-display text-sm font-bold ${PRIMARY}`;
const BOX = 'rounded-[12px] border border-[#E2DDD5] dark:border-[#332F2A]';

const scoreMeta = (score: number): { label: string; tone: 'green' | 'amber' | 'red' } =>
  score >= 70
    ? { label: 'Great location', tone: 'green' }
    : score >= 40
      ? { label: 'Fair location', tone: 'amber' }
      : { label: 'Far from most', tone: 'red' };

/** "2 of 3 daily places within a 15-minute walk", using weekly or one-off places when none are daily. */
function headline({ needs }: StayLocation): string {
  if (needs.length === 0) return 'Nothing to measure yet. Pin somewhere you want to go.';
  const frequency = needs[0].frequency;
  const group = needs.filter((n) => n.frequency === frequency);
  const near = group.filter((n) => n.walkingMinutes <= NEARBY_MINUTES).length;
  const kind = frequency === 'once' ? 'one-off' : frequency;
  return `${near} of ${group.length} ${kind} ${group.length === 1 ? 'place' : 'places'} within a ${NEARBY_MINUTES}-minute walk`;
}

interface CityMapPanelProps {
  destination: Destination;
  places: SavedPlace[];
}

export const CityMapPanel: React.FC<CityMapPanelProps> = ({ destination, places }) => {
  const { state, upsertSavedPlace } = useNomad();
  const [selectedId, setSelectedId] = useState<string>();
  const [pinTarget, setPinTarget] = useState<SavedPlace | null>(null);
  const [planningId, setPlanningId] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ place?: SavedPlace; category?: PlaceCategory } | null>(null);

  const { spots, stays, unpinned } = useMemo(() => summariseCityMap(places), [places]);
  const mapPlaces = useMemo(() => places.filter((p) => p.status !== 'rejected'), [places]);
  const hasPins = mapPlaces.length > unpinned.length;
  const centre = useMemo(
    () =>
      hasPins || (destination.lat === 0 && destination.lng === 0)
        ? undefined
        : { lat: destination.lat, lng: destination.lng, zoom: 12 },
    [hasPins, destination.lat, destination.lng]
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className={`max-w-xl text-xs ${MUTED}`}>
          Add what you want to do in {destination.city}, then hotels or hostels to see which is best placed.
        </p>
        <div className={`flex flex-wrap items-center gap-2 text-xs ${MUTED}`}>
          Add by hand:
          <button
            type="button"
            onClick={() => setEditing({ category: 'tourist_attraction' })}
            className="we-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.5} /> Something to do
          </button>
          <button
            type="button"
            onClick={() => setEditing({ category: 'hotel' })}
            className="we-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.5} /> Place to stay
          </button>
        </div>
      </div>

      <CityPlaceSearch
        destination={destination}
        places={places}
        pinTarget={pinTarget}
        onPinTargetDone={() => setPinTarget(null)}
        onSaved={setSelectedId}
        onEdit={(place) => {
          setPinTarget(null);
          setEditing({ place });
        }}
      />

      {hasPins || centre ? (
        <InteractiveMap
          places={mapPlaces}
          theme={state.theme}
          selectedPlaceId={selectedId}
          onSelectPlace={(p) => setSelectedId(p.id)}
          centerOverride={centre}
          showSearch={false}
          heightClass="h-[320px] sm:h-[420px]"
        />
      ) : (
        <p className={`${BOX} p-6 text-center text-xs ${MUTED}`}>
          The map appears once a place here has a pin, or {destination.city} has a map location.
        </p>
      )}

      {unpinned.length > 0 && (
        <section className="space-y-2 rounded-[12px] border border-[#B45309]/30 bg-[#B45309]/10 p-4 dark:border-[#F59E0B]/30 dark:bg-[#F59E0B]/10">
          <h3 className={HEADING}>Not counted: no map pin ({unpinned.length})</h3>
          <ul className="flex flex-wrap gap-2">
            {unpinned.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => setPinTarget({ ...p })}
                  className="we-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                >
                  <MapPin className="h-3.5 w-3.5" strokeWidth={1.5} /> Find pin: {p.name}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-2.5">
        <h3 className={HEADING}>Places to stay, best located first</h3>
        {stays.length === 0 ? (
          <p className={`text-xs ${MUTED}`}>Add a hotel, hostel, apartment or coliving with a map pin to compare it.</p>
        ) : (
          <ol className="space-y-2.5">
            {stays.map((s) => (
              <li
                key={s.stay.id}
                className={`${BOX} space-y-2 p-4 ${s.stay.id === selectedId ? 'border-[#2F5D50] dark:border-[#52947E]' : ''}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    aria-pressed={s.stay.id === selectedId}
                    onClick={() => setSelectedId(s.stay.id)}
                    className={`text-left text-sm font-semibold hover:underline ${PRIMARY}`}
                  >
                    {s.stay.name}
                  </button>
                  <span className="flex flex-wrap items-center gap-2">
                    <span className={`font-mono text-xs tabular-nums ${PRIMARY}`}>
                      {s.stay.price
                        ? `${formatMoney(s.stay.price, s.stay.priceCurrency)}${
                            s.stay.pricingFrequency === 'unknown' ? '' : `/${s.stay.pricingFrequency.replace('_', '-')}`
                          }`
                        : 'Price unknown'}
                    </span>
                    {s.score !== null && (
                      <SemanticLabel tone={scoreMeta(s.score).tone}>
                        {scoreMeta(s.score).label} · {s.score}/100
                      </SemanticLabel>
                    )}
                  </span>
                </div>
                <p className={`text-xs ${MUTED}`}>{headline(s)}</p>
                {s.needs.length > 0 && (
                  <ul className={`flex flex-wrap gap-x-4 gap-y-1 text-xs ${MUTED}`}>
                    {s.needs.map((n) => (
                      <li key={n.place.id}>
                        {n.place.name}{' '}
                        <span className={`font-mono tabular-nums ${n.walkingMinutes <= NEARBY_MINUTES ? SAGE : ''}`}>
                          {n.walkingMinutes <= 60 ? `${n.walkingMinutes} min` : `${n.distanceKm.toFixed(1)} km`}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <button
                  type="button"
                  onClick={() => setPlanningId(s.stay.id)}
                  className={`text-xs font-semibold hover:underline ${SAGE}`}
                >
                  Plan a stay here
                </button>
              </li>
            ))}
          </ol>
        )}
        <p className={`text-[11px] ${MUTED}`}>
          Scores favour places you visit daily. If you save several gyms, cafés or similar with the same frequency, only
          the nearest counts. Walking times are estimated from straight-line distance, so check key routes. Noise and
          safety are not included.
        </p>
      </section>

      <section className="space-y-2.5">
        <h3 className={HEADING}>What you want to do ({spots.length})</h3>
        {spots.length === 0 ? (
          <p className={`text-xs ${MUTED}`}>Nothing saved yet. Add your gym, coworking space, beaches and sights.</p>
        ) : (
          <ul className={`${BOX} divide-y divide-[#E2DDD5] dark:divide-[#332F2A]`}>
            {spots.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 p-3 text-xs">
                <div className="min-w-0">
                  {canPlotPlaceOnOpenStreetMap(p) ? (
                    <button
                      type="button"
                      onClick={() => setSelectedId(p.id)}
                      className={`text-left font-semibold hover:underline ${PRIMARY}`}
                    >
                      {p.name}
                    </button>
                  ) : (
                    <span className={`font-semibold ${PRIMARY}`}>{p.name}</span>
                  )}
                  <p className={MUTED}>{p.customCategoryLabel || PLACE_CATEGORY_META[p.category].label}</p>
                </div>
                <select
                  aria-label={`How often you'll visit ${p.name}`}
                  value={visitFrequency(p)}
                  onChange={(e) =>
                    upsertSavedPlace({
                      ...p,
                      visitFrequency: e.target.value as VisitFrequency,
                      updatedAt: new Date().toISOString(),
                    })
                  }
                  className="we-input shrink-0 px-2.5 py-1.5 text-xs"
                >
                  {VISIT_FREQUENCIES.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </li>
            ))}
          </ul>
        )}
      </section>

      {planningId && (
        <PlanStayModal
          destination={destination}
          places={places}
          accommodationId={planningId}
          onClose={() => setPlanningId(null)}
        />
      )}
      {/* In a portal so the profile's backdrop filter cannot trap the fixed-position editor */}
      {editing &&
        createPortal(
          <PlaceEditorModal
            open
            initialPlace={editing.place}
            defaultCategory={editing.category}
            defaultCity={destination.city}
            defaultCountry={destination.country}
            onClose={() => setEditing(null)}
          />,
          document.body
        )}
    </div>
  );
};
