import { useEffect, useRef } from 'react';
import { getDesktopBridge } from '../core/desktopBridge';

interface NativeWebViewportProps {
  tabId: string;
  url: string;
  isAnonymous: boolean;
  suspendedByOverlay: boolean;
}

/**
 * Mounts and syncs a real native Chromium WebContentsView when running inside
 * the installed Windows 10/11 Electron application.
 */
export function NativeWebViewport({
  tabId,
  url,
  isAnonymous,
  suspendedByOverlay,
}: NativeWebViewportProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const desktop = getDesktopBridge();
    if (!desktop) return;

    if (suspendedByOverlay) {
      desktop.hideWebTab().catch(() => {});
      return;
    }

    const syncBounds = () => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      desktop
        .setWebViewportBounds({
          x: Math.round(rect.left),
          y: Math.round(rect.top),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        })
        .catch(() => {});
    };

    syncBounds();
    desktop.showWebTab({ tabId, url, isAnonymous }).catch(() => {});

    const observer = new ResizeObserver(syncBounds);
    if (containerRef.current) {
      observer.observe(containerRef.current);
    }
    window.addEventListener('resize', syncBounds);

    return () => {
      observer.disconnect();
      window.removeEventListener('resize', syncBounds);
    };
  }, [tabId, url, isAnonymous, suspendedByOverlay]);

  useEffect(() => {
    const desktop = getDesktopBridge();
    if (!desktop) return;
    return () => {
      desktop.hideWebTab().catch(() => {});
    };
  }, []);

  return (
    <main
      ref={containerRef}
      aria-label="Nativní webový panel Chromium"
      className="flex-1 w-full h-full bg-white dark:bg-[#0B0F17] flex items-center justify-center"
    >
      {suspendedByOverlay && (
        <p className="text-xs text-slate-400">
          Zavřete nabídku prohlížeče pro návrat na otevřenou stránku.
        </p>
      )}
    </main>
  );
}
