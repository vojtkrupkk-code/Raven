import { useEffect, useState } from 'react';
import { getDesktopBridge, isLocalInstalledApp } from '../core/desktopBridge';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export interface WindowsInstallerInfo {
  available: boolean;
  filename: string;
  version: string;
  sizeBytes: number;
  downloadUrl: string;
  zipAvailable?: boolean;
  zipFilename?: string;
  zipSizeBytes?: number;
  zipDownloadUrl?: string;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(() => isLocalInstalledApp());
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    if (isLocalInstalledApp()) {
      setIsInstalled(true);
      return;
    }

    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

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

  const install = async (): Promise<boolean> => {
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

export function useWindowsInstallerInfo(): WindowsInstallerInfo | null {
  const desktop = getDesktopBridge();
  const [info, setInfo] = useState<WindowsInstallerInfo | null>(null);

  useEffect(() => {
    if (desktop || isLocalInstalledApp()) return;
    let active = true;
    fetch('/api/windows-installer')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data && typeof data.available === 'boolean') {
          setInfo(data as WindowsInstallerInfo);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [desktop]);

  return info;
}
