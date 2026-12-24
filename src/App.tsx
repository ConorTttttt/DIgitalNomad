import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  Briefcase,
  ChevronLeft,
  ChevronRight,
  Compass,
  Globe2,
  Home,
  Link2,
  Moon,
  Sparkles,
  Sun,
  User,
  X,
} from 'lucide-react';
import { NomadProvider, useNomad } from './context/NomadContext';
import { HomeView, type NavSection } from './components/views/HomeView';
import { ExploreView } from './components/views/ExploreView';
import { SavedView } from './components/views/SavedView';
import { TripsView } from './components/views/TripsView';
import { ProfileView } from './components/views/ProfileView';
import { countryId } from './utils/countries';
import { DestinationProfileModal } from './components/views/DestinationProfileModal';
import { OnboardingModal } from './components/modals/OnboardingModal';
import { QuickSaveModal } from './components/modals/QuickSaveModal';
import { AIAssistantDrawer } from './components/modals/AIAssistantDrawer';
import { CloudMigrationPreviewModal } from './components/modals/CloudMigrationPreviewModal';
import { ErrorBoundary } from './components/shared/ErrorBoundary';
import { OfflineIndicator, PWAInstallButton } from './hooks/usePWA';
import {
  parseWebShareTargetParams,
  type WebShareTargetPayload,
} from './utils/googleMapsIntegration';

const NAV_ITEMS: { id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'explore', label: 'Explore', icon: Compass },
  { id: 'saved', label: 'Saved', icon: Bookmark },
  { id: 'trips', label: 'Trips', icon: Briefcase },
  { id: 'profile', label: 'Profile', icon: User },
];

const NomadShell: React.FC = () => {
  const { state, allDestinations, toggleTheme, cloudSync } = useNomad();
  const [section, setSection] = useState<NavSection>('home');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const [quickSaveOpen, setQuickSaveOpen] = useState(false);
  const [quickSaveContext, setQuickSaveContext] = useState<{
    city?: string;
    country?: string;
    sharePayload?: WebShareTargetPayload | null;
  }>({});
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [activeDestId, setActiveDestId] = useState<string | null>(null);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  // Listen for Tier 1 & Tier 2 Google Maps Platform quota exhaustion events
  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  // Handle incoming PWA Web Share Target (/share-target?title=...&text=...&url=...)
  useEffect(() => {
    const pathname = window.location.pathname;
    const payload = parseWebShareTargetParams(window.location.search, pathname);
    const isShareTargetRoute = pathname.replace(/\/+$/, '').endsWith('/share-target');
    if (payload) {
      setSection('saved');
      setQuickSaveContext({
        city: payload.suggestedCity,
        country: payload.suggestedCountry,
        sharePayload: payload,
      });
      setQuickSaveOpen(true);
      try {
        window.history.replaceState({}, '', '/');
      } catch {
        // Ignore history restrictions in sandboxed frames
      }
    } else if (isShareTargetRoute) {
      // Empty /share-target hit: open Quick Save in manual paste-link fallback mode and clean URL
      setSection('saved');
      setQuickSaveContext({ sharePayload: null });
      setQuickSaveOpen(true);
      try {
        window.history.replaceState({}, '', '/');
      } catch {
        // Ignore history restrictions in sandboxed frames
      }
    }
  }, []);

  const [exploreCountryId, setExploreCountryId] = useState<string | null>(null);
  const [exploreVisit, setExploreVisit] = useState(0); // remounts Explore on its Countries tab

  const activeDestination = useMemo(
    () => (activeDestId ? allDestinations.find((d) => d.id === activeDestId) || null : null),
    [activeDestId, allDestinations]
  );

  const handleOpenQuickSave = (city?: string, country?: string) => {
    setQuickSaveContext({ city, country, sharePayload: null });
    setQuickSaveOpen(true);
  };

  const currentNavLabel = NAV_ITEMS.find((n) => n.id === section)?.label || 'Home';

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-slate-900 dark:bg-slate-950 dark:text-slate-100 flex flex-col">
      {gmpQuotaExceeded && (
        <div
          role="alert"
          className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm flex items-center justify-center gap-3"
        >
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
          <button
            type="button"
            onClick={() => setGmpQuotaExceeded(false)}
            aria-label="Dismiss Google Maps quota notice"
            className="rounded p-1 text-amber-800 hover:bg-amber-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      <div className="flex flex-1 min-h-0">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden lg:flex lg:flex-col lg:sticky lg:top-0 lg:h-screen shrink-0 border-r border-slate-200 bg-[#0F1E36] text-slate-100 transition-all duration-200 dark:border-slate-800 ${
          sidebarCollapsed ? 'w-20' : 'w-64'
        }`}
      >
        <div className="flex h-16 items-center justify-between px-4 border-b border-white/10">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-500 text-white shadow-xs">
              <Globe2 className="h-5 w-5" />
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <p className="font-display text-base font-bold tracking-tight text-white truncate">
                  NomadHQ
                </p>
                <p className="text-[11px] text-teal-300/90 truncate">Local-First Planner</p>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            {sidebarCollapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav aria-label="Primary navigation" className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-teal-600 text-white shadow-xs'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                } ${sidebarCollapsed ? 'justify-center' : ''}`}
                title={sidebarCollapsed ? item.label : undefined}
              >
                <Icon className="h-5 w-5 shrink-0" />
                {!sidebarCollapsed && <span>{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-3 space-y-2">
          <button
            type="button"
            onClick={() => handleOpenQuickSave()}
            className={`flex w-full items-center justify-center gap-2 rounded-xl bg-white/10 px-3 py-2.5 text-xs font-semibold text-white hover:bg-white/20 transition-colors`}
            title="Quick Save Place"
          >
            <Link2 className="h-4 w-4 text-teal-300 shrink-0" />
            {!sidebarCollapsed && <span>Quick Save Link</span>}
          </button>
          {!sidebarCollapsed && (
            <div className="rounded-xl bg-white/5 px-3 py-2 text-[11px] text-slate-300">
              <p className="font-semibold text-white truncate">{state.preferences.name}</p>
              <p className="text-slate-400 truncate">
                {state.preferences.employerTimeZone} · {state.preferences.preferredCurrency}
              </p>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Compact Top Bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-slate-200/80 bg-[#FAF9F6]/90 px-4 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/90 lg:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0F1E36] text-teal-400 lg:hidden">
              <Globe2 className="h-4 w-4" />
            </div>
            <span className="font-display text-base font-bold text-slate-900 dark:text-white truncate">
              {currentNavLabel}
            </span>
            <button
              type="button"
              onClick={() => setSection('profile')}
              className="hidden sm:inline-flex items-center rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
              title="Open Profile & Sync Settings"
            >
              {cloudSync.status === 'synced'
                ? 'Local-First · Cloud Synced'
                : cloudSync.status === 'syncing'
                  ? 'Synchronising…'
                  : cloudSync.status === 'offline_queued'
                    ? `Offline · ${cloudSync.pendingCount} Queued`
                    : cloudSync.status === 'conflict'
                      ? `Sync Conflict (${cloudSync.conflicts.length})`
                      : cloudSync.status === 'error'
                        ? 'Cloud Sync Error'
                        : 'Local-First · Demo Data Labelled'}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={() => handleOpenQuickSave()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F1E36] px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap"
            >
              <Link2 className="h-3.5 w-3.5" />
              <span>Quick Save</span>
            </button>
            <button
              type="button"
              onClick={() => setAssistantOpen(true)}
              aria-label="Open Planning Assistant"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-teal-600" />
              <span className="hidden sm:inline">Assistant</span>
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle dark mode"
              className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
            >
              {state.theme === 'dark' ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
          </div>
        </header>

        {/* Scrollable Workspace */}
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 pb-24 lg:px-8 lg:pb-10">
          {section === 'home' && (
            <HomeView
              onNavigate={setSection}
              onOpenQuickSave={() => handleOpenQuickSave()}
              onOpenDestination={(id) => setActiveDestId(id)}
            />
          )}
          {section === 'explore' && (
            <ExploreView
              key={exploreVisit}
              onOpenDestination={(id) => setActiveDestId(id)}
              countryId={exploreCountryId}
              onSelectCountry={setExploreCountryId}
              onSavePlace={handleOpenQuickSave}
            />
          )}
          {section === 'saved' && (
            <SavedView onOpenQuickSave={() => handleOpenQuickSave()} />
          )}
          {section === 'trips' && (
            <TripsView onOpenDestination={(id) => setActiveDestId(id)} />
          )}
          {section === 'profile' && <ProfileView />}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 flex h-16 items-center justify-around border-t border-slate-200 bg-white/95 px-2 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/95 lg:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`flex min-h-[44px] min-w-[56px] flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors ${
                active
                  ? 'text-teal-700 dark:text-teal-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className={`h-5 w-5 ${active ? 'stroke-[2.25]' : ''}`} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals, Drawers & Offline Banner */}
      {!quickSaveOpen && <OnboardingModal />}
      <QuickSaveModal
        open={quickSaveOpen}
        onClose={() => {
          setQuickSaveOpen(false);
          setQuickSaveContext((prev) => ({ ...prev, sharePayload: null }));
        }}
        defaultCity={quickSaveContext.city}
        defaultCountry={quickSaveContext.country}
        initialSharePayload={quickSaveContext.sharePayload}
      />
      <DestinationProfileModal
        destination={activeDestination}
        onClose={() => setActiveDestId(null)}
        onOpenCountry={(country) => {
          setActiveDestId(null);
          setExploreCountryId(countryId(country));
          setExploreVisit((n) => n + 1);
          setSection('explore');
        }}
        onQuickSaveInCity={(city, country) => {
          setActiveDestId(null);
          handleOpenQuickSave(city, country);
        }}
      />
      <AIAssistantDrawer open={assistantOpen} onClose={() => setAssistantOpen(false)} />
      <CloudMigrationPreviewModal />
      <OfflineIndicator />
      </div>
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <NomadProvider>
        <NomadShell />
      </NomadProvider>
    </ErrorBoundary>
  );
}
