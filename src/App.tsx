import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  Briefcase,
  Calendar,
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
import { CalendarView } from './components/views/CalendarView';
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

const NAV_ITEMS: {
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'explore', label: 'Explore', icon: Compass },
  { id: 'saved', label: 'Saved', icon: Bookmark },
  { id: 'trips', label: 'Trips', icon: Briefcase },
  { id: 'calendar', label: 'Calendar', icon: Calendar },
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
    <div className="min-h-screen bg-[#F7F5F0] text-[#1C1917] dark:bg-[#161513] dark:text-[#F5F2EB] flex flex-col transition-colors duration-150 ease-out">
      {gmpQuotaExceeded && (
        <div
          role="alert"
          className="bg-[#B45309]/10 border-b border-[#B45309]/25 text-[#B45309] dark:bg-[#F59E0B]/15 dark:border-[#F59E0B]/30 dark:text-[#F59E0B] px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 flex items-center justify-center gap-3"
        >
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold hover:opacity-80"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
          <button
            type="button"
            onClick={() => setGmpQuotaExceeded(false)}
            aria-label="Dismiss Google Maps quota notice"
            className="rounded-[10px] p-1 hover:bg-[#B45309]/15 transition-colors duration-150 ease-out"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
        </div>
      )}

      <div className="flex flex-1 min-h-0">
        {/* Desktop Collapsible Sidebar — Warm Editorial Surface */}
        <aside
          className={`hidden lg:flex lg:flex-col lg:sticky lg:top-0 lg:h-screen shrink-0 border-r border-[#E2DDD5] bg-[#FFFFFF] text-[#1C1917] transition-all duration-150 ease-out dark:border-[#332F2A] dark:bg-[#201E1B] dark:text-[#F5F2EB] ${
            sidebarCollapsed ? 'w-20' : 'w-64'
          }`}
        >
          <div className="flex h-16 items-center justify-between px-4 border-b border-[#E2DDD5] dark:border-[#332F2A]">
            <div className="flex items-center gap-2.5 overflow-hidden">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#2F5D50]/12 border border-[#2F5D50]/25 text-[#2F5D50] dark:bg-[#52947E]/15 dark:border-[#52947E]/30 dark:text-[#52947E]">
                <Globe2 className="h-5 w-5" strokeWidth={1.5} />
              </div>
              {!sidebarCollapsed && (
                <div className="min-w-0">
                  <p className="font-display text-base font-bold tracking-tight text-[#1C1917] dark:text-[#F5F2EB] truncate">
                    NomadHQ
                  </p>
                  <p className="text-[11px] text-[#57534E] dark:text-[#A8A29E] truncate">
                    Local-First Planner
                  </p>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="rounded-[10px] p-1.5 text-[#57534E] hover:bg-[#EFECE6] hover:text-[#1C1917] dark:text-[#A8A29E] dark:hover:bg-[#2A2723] dark:hover:text-[#F5F2EB] transition-colors duration-150 ease-out"
            >
              {sidebarCollapsed ? (
                <ChevronRight className="h-4 w-4" strokeWidth={1.5} />
              ) : (
                <ChevronLeft className="h-4 w-4" strokeWidth={1.5} />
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
                  className={`flex w-full items-center gap-3 rounded-[10px] px-3 py-2.5 text-sm font-medium border transition-colors duration-150 ease-out ${
                    active
                      ? 'bg-[#2F5D50]/12 text-[#2F5D50] border-[#2F5D50]/25 font-semibold dark:bg-[#52947E]/15 dark:text-[#52947E] dark:border-[#52947E]/35'
                      : 'border-transparent text-[#57534E] hover:bg-[#EFECE6] hover:text-[#1C1917] dark:text-[#A8A29E] dark:hover:bg-[#2A2723] dark:hover:text-[#F5F2EB]'
                  } ${sidebarCollapsed ? 'justify-center' : ''}`}
                  title={sidebarCollapsed ? item.label : undefined}
                >
                  <Icon className="h-5 w-5 shrink-0" strokeWidth={1.5} />
                  {!sidebarCollapsed && <span>{item.label}</span>}
                </button>
              );
            })}
          </nav>

          <div className="border-t border-[#E2DDD5] dark:border-[#332F2A] p-3 space-y-2.5">
            <button
              type="button"
              onClick={() => handleOpenQuickSave()}
              className="we-btn-secondary flex w-full items-center justify-center gap-2 px-3 py-2.5 text-xs font-semibold"
              title="Quick Save Place"
            >
              <Link2 className="h-4 w-4 text-[#2F5D50] dark:text-[#52947E] shrink-0" strokeWidth={1.5} />
              {!sidebarCollapsed && <span>Quick Save Link</span>}
            </button>
            {!sidebarCollapsed && (
              <div className="rounded-[12px] bg-[#EFECE6] dark:bg-[#2A2723] px-3 py-2.5 text-[11px] text-[#57534E] dark:text-[#A8A29E]">
                <p className="font-semibold text-[#1C1917] dark:text-[#F5F2EB] truncate">
                  {state.preferences.name}
                </p>
                <p className="mt-0.5 font-mono text-[10px] truncate">
                  {state.preferences.employerTimeZone} · {state.preferences.preferredCurrency}
                </p>
              </div>
            )}
          </div>
        </aside>

        {/* Main Content Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Compact Top Bar */}
          <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-[#E2DDD5] bg-[#F7F5F0]/90 px-4 backdrop-blur-md dark:border-[#332F2A] dark:bg-[#161513]/90 lg:px-6 transition-colors duration-150 ease-out">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#2F5D50]/12 border border-[#2F5D50]/25 text-[#2F5D50] dark:bg-[#52947E]/15 dark:border-[#52947E]/30 dark:text-[#52947E] lg:hidden">
                <Globe2 className="h-4 w-4" strokeWidth={1.5} />
              </div>
              <span className="font-display text-base font-bold tracking-tight text-[#1C1917] dark:text-[#F5F2EB] truncate">
                {currentNavLabel}
              </span>
              <button
                type="button"
                onClick={() => setSection('profile')}
                className="hidden sm:inline-flex items-center rounded-full border border-[#E2DDD5] bg-[#FFFFFF] px-2.5 py-0.5 text-[11px] font-medium text-[#57534E] hover:bg-[#EFECE6] dark:border-[#332F2A] dark:bg-[#201E1B] dark:text-[#A8A29E] dark:hover:bg-[#2A2723] transition-colors duration-150 ease-out"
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
                className="we-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs whitespace-nowrap"
              >
                <Link2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>Quick Save</span>
              </button>
              <button
                type="button"
                onClick={() => setAssistantOpen(true)}
                aria-label="Open Planning Assistant"
                className="we-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold whitespace-nowrap"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#2F5D50] dark:text-[#52947E]" strokeWidth={1.5} />
                <span className="hidden sm:inline">Assistant</span>
              </button>
              <button
                type="button"
                onClick={toggleTheme}
                aria-label="Toggle dark mode"
                className="we-btn-secondary p-2 text-[#57534E] dark:text-[#A8A29E]"
              >
                {state.theme === 'dark' ? (
                  <Sun className="h-4 w-4 text-[#F59E0B]" strokeWidth={1.5} />
                ) : (
                  <Moon className="h-4 w-4 text-[#57534E]" strokeWidth={1.5} />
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
            {section === 'calendar' && <CalendarView />}
            {section === 'profile' && <ProfileView />}
          </main>
        </div>

        {/* Mobile Bottom Navigation Bar */}
        <nav
          aria-label="Mobile navigation"
          className="fixed inset-x-0 bottom-0 z-30 flex h-16 items-center justify-around gap-0.5 border-t border-[#E2DDD5] bg-[#FFFFFF]/95 px-1.5 backdrop-blur-md dark:border-[#332F2A] dark:bg-[#201E1B]/95 lg:hidden pb-safe"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`flex min-h-[44px] flex-1 min-w-0 flex-col items-center justify-center gap-0.5 rounded-[10px] px-1 py-1 text-[10px] font-medium transition-colors duration-150 ease-out ${
                  active
                    ? 'bg-[#2F5D50]/12 text-[#2F5D50] font-semibold dark:bg-[#52947E]/15 dark:text-[#52947E]'
                    : 'text-[#57534E] dark:text-[#A8A29E]'
                }`}
              >
                <Icon className="h-5 w-5 shrink-0" strokeWidth={1.5} />
                <span className="truncate max-w-full">{item.label}</span>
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
