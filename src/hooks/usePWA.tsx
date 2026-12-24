import React, { useEffect, useState } from 'react';
import { Download, WifiOff } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const userAgent = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(userAgent));

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    install,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center gap-2 rounded-[10px] border border-[#2F5D50]/30 bg-[#2F5D50]/12 px-3 py-2 text-xs font-semibold text-[#2F5D50] hover:bg-[#2F5D50]/20 dark:border-[#52947E]/35 dark:bg-[#52947E]/15 dark:text-[#52947E] transition-colors duration-150 ease-out whitespace-nowrap shrink-0"
      >
        <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
        {compact ? 'Install' : 'Install App'}
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="we-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
          Install on iOS
        </button>
        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#161513]/60 p-4 backdrop-blur-xs">
            <div className="we-card w-full max-w-sm p-6 shadow-xl">
              <h3 className="font-display text-base font-semibold text-[#1C1917] dark:text-[#F5F2EB]">
                Install NomadHQ on iPhone / iPad
              </h3>
              <p className="mt-2 text-sm text-[#57534E] dark:text-[#A8A29E] leading-relaxed">
                1. Tap the <strong className="text-[#1C1917] dark:text-[#F5F2EB]">Share</strong> icon in Safari.<br />
                2. Scroll down and select <strong className="text-[#1C1917] dark:text-[#F5F2EB]">Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="we-btn-primary mt-4 w-full py-2.5 text-sm"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 left-4 z-50 lg:bottom-4 flex items-center gap-2 rounded-full border border-[#B45309]/30 bg-[#B45309] px-3.5 py-2 text-xs font-medium text-white shadow-lg dark:bg-[#F59E0B] dark:text-[#161513]"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
      <span>Offline Mode — Local saved data remains available.</span>
    </div>
  );
};
