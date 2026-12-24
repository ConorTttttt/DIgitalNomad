import { ALL_INITIAL_DESTINATIONS } from '../data/destinations';
import type { Destination, DestinationOverride, NomadAppState } from '../types/nomad';

function applyOverride(d: Destination, o: DestinationOverride): Destination {
  return {
    ...d,
    ...o.fields,
    immigration: { ...d.immigration, ...o.immigration },
    costEstimate: o.costEstimate ?? d.costEstimate,
    monthlyClimate: d.monthlyClimate.map((m) => ({ ...m, ...o.climateByMonth?.[String(m.month)] })),
    sources: [...d.sources, ...o.sources],
    updatedAt: o.updatedAt,
  };
}

/** Built-in and imported destinations with researched updates and personal notes applied. */
export function resolveDestinations(
  state: Pick<NomadAppState, 'customDestinations' | 'destinationOverrides' | 'destinationNotes'>
): Destination[] {
  return [...ALL_INITIAL_DESTINATIONS, ...state.customDestinations].map((d) => {
    const override = state.destinationOverrides?.[d.id];
    return {
      ...(override ? applyOverride(d, override) : d),
      personalNotes: state.destinationNotes[d.id] ?? d.personalNotes ?? '',
    };
  });
}
