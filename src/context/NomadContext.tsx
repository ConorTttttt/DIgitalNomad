import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type {
  Destination,
  DestinationStay,
  ExchangeRatesConfig,
  ExpenseItem,
  LifestylePlan,
  NomadAppState,
  PlaceCollection,
  SavedPlace,
  Trip,
  UserPreferences,
  VisaStayLog,
} from '../types/nomad';
import { createInitialAppState } from '../data/seedData';
import { localStorageAdapter } from '../services/storageAdapter';
import { useServerSync, type SyncStatus } from '../hooks/useServerSync';
import { resolveDestinations } from '../utils/destinationOverrides';

interface NomadContextValue {
  state: NomadAppState;
  syncStatus: SyncStatus;
  allDestinations: Destination[];
  updatePreferences: (patch: Partial<UserPreferences>) => void;
  toggleTheme: () => void;
  toggleSaveDestination: (destinationId: string) => void;
  setDestinationNote: (destinationId: string, note: string) => void;
  importCustomDestinations: (newDests: Destination[]) => void;
  upsertSavedPlace: (place: SavedPlace) => void;
  deleteSavedPlace: (placeId: string) => void;
  upsertCollection: (collection: PlaceCollection) => void;
  deleteCollection: (collectionId: string) => void;
  upsertLifestylePlan: (plan: LifestylePlan) => void;
  deleteLifestylePlan: (planId: string) => void;
  setPreferredLifestylePlan: (planId: string, destinationId: string) => void;
  upsertTrip: (trip: Trip) => void;
  deleteTrip: (tripId: string) => void;
  updateStayInTrip: (tripId: string, stayId: string, patch: Partial<DestinationStay>) => void;
  addExpenseToTrip: (tripId: string, expense: ExpenseItem) => void;
  deleteExpenseFromTrip: (tripId: string, expenseId: string) => void;
  upsertVisaLog: (log: VisaStayLog) => void;
  deleteVisaLog: (logId: string) => void;
  updateExchangeRates: (config: ExchangeRatesConfig) => void;
  resetToDemoData: () => void;
  clearAllLocalData: () => void;
  importBackupJSON: (raw: string) => void;
  exportBackupJSON: () => string;
}

const NomadContext = createContext<NomadContextValue | null>(null);

export const NomadProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<NomadAppState>(() => {
    const loaded = localStorageAdapter.load();
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1' && !loaded.preferences.onboardingCompleted) {
        loaded.preferences = { ...loaded.preferences, onboardingCompleted: true };
      }
    }
    return loaded;
  });

  // Persist every state transition locally
  useEffect(() => {
    localStorageAdapter.save(state);
  }, [state]);

  const syncStatus = useServerSync(state, setState);

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (state.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [state.theme]);

  const { customDestinations, destinationOverrides, destinationNotes } = state;
  const allDestinations = useMemo(
    () => resolveDestinations({ customDestinations, destinationOverrides, destinationNotes }),
    [customDestinations, destinationOverrides, destinationNotes]
  );

  const value = useMemo<NomadContextValue>(
    () => ({
      state,
      syncStatus,
      allDestinations,
      updatePreferences: (patch) =>
        setState((prev) => ({
          ...prev,
          preferences: {
            ...prev.preferences,
            ...patch,
            updatedAt: new Date().toISOString(),
          },
        })),
      toggleTheme: () =>
        setState((prev) => ({
          ...prev,
          theme: prev.theme === 'dark' ? 'light' : 'dark',
        })),
      toggleSaveDestination: (destinationId) =>
        setState((prev) => {
          const exists = prev.savedDestinationIds.includes(destinationId);
          return {
            ...prev,
            savedDestinationIds: exists
              ? prev.savedDestinationIds.filter((id) => id !== destinationId)
              : [...prev.savedDestinationIds, destinationId],
          };
        }),
      setDestinationNote: (destinationId, note) =>
        setState((prev) => ({
          ...prev,
          destinationNotes: {
            ...prev.destinationNotes,
            [destinationId]: note,
          },
        })),
      importCustomDestinations: (newDests) =>
        setState((prev) => ({
          ...prev,
          customDestinations: [...prev.customDestinations, ...newDests],
        })),
      upsertSavedPlace: (place) =>
        setState((prev) => {
          const idx = prev.savedPlaces.findIndex((p) => p.id === place.id);
          const next = [...prev.savedPlaces];
          const updated = { ...place, updatedAt: new Date().toISOString() };
          if (idx >= 0) next[idx] = updated;
          else next.unshift(updated);
          return { ...prev, savedPlaces: next };
        }),
      deleteSavedPlace: (placeId) =>
        setState((prev) => ({
          ...prev,
          savedPlaces: prev.savedPlaces.filter((p) => p.id !== placeId),
        })),
      upsertCollection: (collection) =>
        setState((prev) => {
          const idx = prev.collections.findIndex((c) => c.id === collection.id);
          const next = [...prev.collections];
          if (idx >= 0) next[idx] = collection;
          else next.push(collection);
          return { ...prev, collections: next };
        }),
      deleteCollection: (collectionId) =>
        setState((prev) => ({
          ...prev,
          collections: prev.collections.filter((c) => c.id !== collectionId),
          savedPlaces: prev.savedPlaces.map((p) => ({
            ...p,
            collectionIds: p.collectionIds.filter((id) => id !== collectionId),
          })),
        })),
      upsertLifestylePlan: (plan) =>
        setState((prev) => {
          const idx = prev.lifestylePlans.findIndex((p) => p.id === plan.id);
          const next = [...prev.lifestylePlans];
          const updated = { ...plan, updatedAt: new Date().toISOString() };
          if (idx >= 0) next[idx] = updated;
          else next.unshift(updated);
          return { ...prev, lifestylePlans: next };
        }),
      deleteLifestylePlan: (planId) =>
        setState((prev) => ({
          ...prev,
          lifestylePlans: prev.lifestylePlans.filter((p) => p.id !== planId),
        })),
      setPreferredLifestylePlan: (planId, destinationId) =>
        setState((prev) => ({
          ...prev,
          lifestylePlans: prev.lifestylePlans.map((p) =>
            p.destinationId === destinationId ? { ...p, isPreferred: p.id === planId } : p
          ),
        })),
      upsertTrip: (trip) =>
        setState((prev) => {
          const idx = prev.trips.findIndex((t) => t.id === trip.id);
          const next = [...prev.trips];
          const updated = { ...trip, updatedAt: new Date().toISOString() };
          if (idx >= 0) next[idx] = updated;
          else next.unshift(updated);
          return { ...prev, trips: next };
        }),
      deleteTrip: (tripId) =>
        setState((prev) => ({
          ...prev,
          trips: prev.trips.filter((t) => t.id !== tripId),
        })),
      updateStayInTrip: (tripId, stayId, patch) =>
        setState((prev) => ({
          ...prev,
          trips: prev.trips.map((trip) => {
            if (trip.id !== tripId) return trip;
            return {
              ...trip,
              updatedAt: new Date().toISOString(),
              stays: trip.stays.map((s) => (s.id === stayId ? { ...s, ...patch } : s)),
            };
          }),
        })),
      addExpenseToTrip: (tripId, expense) =>
        setState((prev) => ({
          ...prev,
          trips: prev.trips.map((trip) =>
            trip.id === tripId
              ? { ...trip, expenses: [expense, ...trip.expenses], updatedAt: new Date().toISOString() }
              : trip
          ),
        })),
      deleteExpenseFromTrip: (tripId, expenseId) =>
        setState((prev) => ({
          ...prev,
          trips: prev.trips.map((trip) =>
            trip.id === tripId
              ? {
                  ...trip,
                  expenses: trip.expenses.filter((e) => e.id !== expenseId),
                  updatedAt: new Date().toISOString(),
                }
              : trip
          ),
        })),
      upsertVisaLog: (log) =>
        setState((prev) => {
          const idx = prev.visaLogs.findIndex((l) => l.id === log.id);
          const next = [...prev.visaLogs];
          if (idx >= 0) next[idx] = log;
          else next.unshift(log);
          return { ...prev, visaLogs: next };
        }),
      deleteVisaLog: (logId) =>
        setState((prev) => ({
          ...prev,
          visaLogs: prev.visaLogs.filter((l) => l.id !== logId),
        })),
      updateExchangeRates: (config) =>
        setState((prev) => ({
          ...prev,
          exchangeRates: config,
        })),
      resetToDemoData: () => {
        const seeded = createInitialAppState();
        seeded.preferences.onboardingCompleted = true;
        localStorageAdapter.save(seeded);
        setState(seeded);
      },
      clearAllLocalData: () => {
        const cleared = localStorageAdapter.clear();
        setState(cleared);
      },
      importBackupJSON: (raw) => {
        const merged = localStorageAdapter.importJSON(raw);
        setState(merged);
      },
      exportBackupJSON: () => localStorageAdapter.exportJSON(state),
    }),
    [state, syncStatus, allDestinations]
  );

  return <NomadContext.Provider value={value}>{children}</NomadContext.Provider>;
};

export function useNomad(): NomadContextValue {
  const ctx = useContext(NomadContext);
  if (!ctx) throw new Error('useNomad must be used inside NomadProvider');
  return ctx;
}
