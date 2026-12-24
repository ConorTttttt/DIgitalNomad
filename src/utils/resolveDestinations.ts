import { ALL_INITIAL_DESTINATIONS } from '../data/destinations';
import type { Destination, NomadAppState } from '../types/nomad';

/**
 * Built-in and custom destinations with personal notes. A custom destination that shares
 * a built-in id is a researched correction and takes its place.
 */
export function resolveDestinations({
  customDestinations,
  destinationNotes,
}: Pick<NomadAppState, 'customDestinations' | 'destinationNotes'>): Destination[] {
  const byId = new Map([...ALL_INITIAL_DESTINATIONS, ...customDestinations].map((d) => [d.id, d]));
  return [...byId.values()].map((d) => ({
    ...d,
    personalNotes: destinationNotes[d.id] ?? d.personalNotes ?? '',
  }));
}
