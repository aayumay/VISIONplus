import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { Download, MoreVertical, Share, Smartphone, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

const DISMISS_STORAGE_KEY = 'vision_pwa_install_dismissed_until';
const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: 'accepted' | 'dismissed';
    platform: string;
  }>;
  prompt(): Promise<void>;
}

interface NavigatorWithStandalone extends Navigator {
  standalone?: boolean;
}

let earlyDeferredPrompt: BeforeInstallPromptEvent | null = null;
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event: Event) => {
    event.preventDefault();
    earlyDeferredPrompt = event as BeforeInstallPromptEvent;
  });
}

function checkIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const mediaMatch =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone =
    (window.navigator as NavigatorWithStandalone).standalone === true;
  return mediaMatch || iosStandalone;
}

function checkIsIosDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent;
  const isAppleMobile = /iPhone|iPad|iPod/i.test(ua);
  const isIpadOs =
    window.navigator.platform === 'MacIntel' &&
    window.navigator.maxTouchPoints > 1;
  return isAppleMobile || isIpadOs;
}

function isBannerSnoozed(): boolean {
  try {
    const raw = window.localStorage.getItem(DISMISS_STORAGE_KEY);
    if (!raw) return false;
    const until = Number(raw);
    return Number.isFinite(until) && until > Date.now();
  } catch {
    return false;
  }
}

interface PwaInstallContextValue {
  isInstalled: boolean;
  canNativePrompt: boolean;
  isIos: boolean;
  isBannerDismissed: boolean;
  guideOpen: boolean;
  setGuideOpen: (open: boolean) => void;
  triggerInstall: () => Promise<void>;
  dismissBanner: () => void;
}

const PwaInstallContext = createContext<PwaInstallContextValue | undefined>(
  undefined
);

export function PwaInstallProvider({ children }: { children: ReactNode }) {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(() => earlyDeferredPrompt);
  const [isInstalled, setIsInstalled] = useState<boolean>(() =>
    checkIsStandalone()
  );
  const [isBannerDismissed, setIsBannerDismissed] = useState<boolean>(() =>
    isBannerSnoozed()
  );
  const [guideOpen, setGuideOpen] = useState(false);

  const isIos = useMemo(() => checkIsIosDevice(), []);

  useEffect(() => {
    setIsInstalled(checkIsStandalone());

    const mediaQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(display-mode: standalone)')
        : null;

    const handleDisplayModeChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        setIsInstalled(true);
        setDeferredPrompt(null);
      }
    };

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      const promptEvent = event as BeforeInstallPromptEvent;
      earlyDeferredPrompt = promptEvent;
      setDeferredPrompt(promptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      earlyDeferredPrompt = null;
      setDeferredPrompt(null);
      setGuideOpen(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    mediaQuery?.addEventListener('change', handleDisplayModeChange);

    return () => {
      window.removeEventListener(
        'beforeinstallprompt',
        handleBeforeInstallPrompt
      );
      window.removeEventListener('appinstalled', handleAppInstalled);
      mediaQuery?.removeEventListener('change', handleDisplayModeChange);
    };
  }, []);

  const dismissBanner = useCallback(() => {
    try {
      window.localStorage.setItem(
        DISMISS_STORAGE_KEY,
        String(Date.now() + SNOOZE_MS)
      );
    } catch {
      // Ignore storage errors in restricted browsing modes
    }
    setIsBannerDismissed(true);
  }, []);

  const triggerInstall = useCallback(async () => {
    if (isInstalled) return;

    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      earlyDeferredPrompt = null;
      setDeferredPrompt(null);
      if (outcome === 'accepted') {
        setIsInstalled(true);
      }
      return;
    }

    setGuideOpen(true);
  }, [deferredPrompt, isInstalled]);

  const value = useMemo<PwaInstallContextValue>(
    () => ({
      isInstalled,
      canNativePrompt: Boolean(deferredPrompt),
      isIos,
      isBannerDismissed,
      guideOpen,
      setGuideOpen,
      triggerInstall,
      dismissBanner,
    }),
    [
      deferredPrompt,
      dismissBanner,
      guideOpen,
      isBannerDismissed,
      isInstalled,
      isIos,
      triggerInstall,
    ]
  );

  return (
    <PwaInstallContext.Provider value={value}>
      {children}
    </PwaInstallContext.Provider>
  );
}

export function usePwaInstall(): PwaInstallContextValue {
  const ctx = useContext(PwaInstallContext);
  if (!ctx) {
    throw new Error('usePwaInstall must be used within a PwaInstallProvider');
  }
  return ctx;
}

export function InstallAppButton({
  className,
  variant = 'outline',
  size = 'sm',
  iconOnly = false,
}: {
  className?: string;
  variant?: 'default' | 'outline' | 'teal' | 'ghost' | 'secondary';
  size?: 'default' | 'sm' | 'lg' | 'icon';
  iconOnly?: boolean;
}) {
  const { isInstalled, triggerInstall } = usePwaInstall();

  if (isInstalled) {
    return null;
  }

  return (
    <Button
      type="button"
      variant={variant}
      size={iconOnly ? 'icon' : size}
      title="Install App"
      aria-label="Install App"
      onClick={() => void triggerInstall()}
      className={cn(
        'no-print shrink-0 border-[#2A9D8F]/30 text-[#2A9D8F] hover:bg-[#E6F6F4] hover:text-[#21867A] print:hidden',
        iconOnly ? 'gap-0 px-0' : 'gap-1.5',
        className
      )}
    >
      <Download className="h-3.5 w-3.5" />
      {!iconOnly && <span>Install App</span>}
    </Button>
  );
}

export function InstallAppPrompt() {
  const {
    isInstalled,
    isIos,
    isBannerDismissed,
    guideOpen,
    setGuideOpen,
    triggerInstall,
    dismissBanner,
  } = usePwaInstall();

  if (isInstalled) {
    return null;
  }

  return (
    <>
      {!isBannerDismissed && (
        <div
          role="region"
          aria-label="Install Vision+ App"
          className="no-print fixed inset-x-0 bottom-3 z-50 mx-auto max-w-xl px-4 print:hidden"
        >
          <div className="flex flex-col gap-3 rounded-xl border border-[#E5E7EB] bg-white p-3.5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#2A9D8F]/20 bg-[#E6F6F4] text-[#2A9D8F]">
                <Smartphone className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#111315]">
                  Install Vision+ App
                </p>
                <p className="text-xs text-[#6B7280]">
                  Install Vision+ App for quick full-screen access on this device.
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={dismissBanner}
                className="text-xs text-[#6B7280] hover:text-[#111315]"
              >
                Not Now
              </Button>
              <Button
                type="button"
                variant="teal"
                size="sm"
                onClick={() => void triggerInstall()}
                className="gap-1.5 text-xs"
              >
                <Download className="h-3.5 w-3.5" />
                Install Now
              </Button>
              <button
                type="button"
                onClick={dismissBanner}
                aria-label="Dismiss install prompt"
                className="rounded-md p-1 text-[#9CA3AF] hover:bg-[#F6F8F9] hover:text-[#111315] sm:hidden"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      <Dialog open={guideOpen} onOpenChange={setGuideOpen}>
        <DialogContent className="no-print max-w-md print:hidden">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Download className="h-4 w-4 text-[#2A9D8F]" />
              Install Vision+ App
            </DialogTitle>
            <DialogDescription>
              {isIos
                ? 'Follow these two quick steps in Safari to install Vision+ on your home screen:'
                : 'Follow these two quick steps in your browser to install Vision+ on this device:'}
            </DialogDescription>
          </DialogHeader>

          {isIos ? (
            <ol className="space-y-3 text-sm text-[#111315]">
              <li className="flex items-start gap-3 rounded-lg border border-[#E5E7EB] bg-[#F6F8F9] p-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#E6F6F4] text-xs font-semibold text-[#2A9D8F]">
                  1
                </span>
                <div className="flex items-center gap-1.5 pt-0.5">
                  <span>Tap the</span>
                  <Share className="inline h-4 w-4 text-[#2A9D8F]" />
                  <span className="font-medium">Share</span>
                  <span>icon in Safari&apos;s toolbar.</span>
                </div>
              </li>
              <li className="flex items-start gap-3 rounded-lg border border-[#E5E7EB] bg-[#F6F8F9] p-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#E6F6F4] text-xs font-semibold text-[#2A9D8F]">
                  2
                </span>
                <div className="pt-0.5">
                  Select <span className="font-medium">&lsquo;Add to Home Screen&rsquo;</span> and tap{' '}
                  <span className="font-medium">Add</span>.
                </div>
              </li>
            </ol>
          ) : (
            <ol className="space-y-3 text-sm text-[#111315]">
              <li className="flex items-start gap-3 rounded-lg border border-[#E5E7EB] bg-[#F6F8F9] p-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#E6F6F4] text-xs font-semibold text-[#2A9D8F]">
                  1
                </span>
                <div className="flex items-center gap-1.5 pt-0.5">
                  <span>Open browser menu (</span>
                  <MoreVertical className="inline h-4 w-4 text-[#2A9D8F]" />
                  <span>)</span>
                </div>
              </li>
              <li className="flex items-start gap-3 rounded-lg border border-[#E5E7EB] bg-[#F6F8F9] p-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#E6F6F4] text-xs font-semibold text-[#2A9D8F]">
                  2
                </span>
                <div className="pt-0.5">
                  Tap <span className="font-medium">&lsquo;Install app&rsquo;</span> or{' '}
                  <span className="font-medium">&lsquo;Add to Home screen&rsquo;</span>.
                </div>
              </li>
            </ol>
          )}

          <div className="flex justify-end pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setGuideOpen(false)}
            >
              Got it
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
