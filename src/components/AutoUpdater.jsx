import React, { useState, useEffect } from 'react';
import { RefreshCw } from 'lucide-react';

export const CURRENT_APP_VERSION = 'v2.4.0';

export function VersionBadge({ className = '' }) {
  const [checking, setChecking] = useState(false);
  const [statusText, setStatusText] = useState('');

  const handleCheck = async (e) => {
    e?.stopPropagation?.();
    setChecking(true);
    setStatusText('Checking...');
    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.ready;
        await reg.update().catch(() => {});
      }
      const res = await fetch(`/api/version?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' }
      });
      const data = await res.json().catch(() => ({}));
      setStatusText('Latest');
      setTimeout(() => setStatusText(''), 2500);
    } catch {
      setStatusText('Offline');
      setTimeout(() => setStatusText(''), 2500);
    } finally {
      setChecking(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleCheck}
      title="App Version - Tap to check for updates"
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono font-bold transition-all shadow-xs ${
        statusText === 'Latest'
          ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
          : 'bg-white/15 hover:bg-white/25 text-white border border-white/20'
      } ${className}`}
      dir="ltr"
    >
      <span className={`w-2 h-2 rounded-full ${checking ? 'bg-amber-400 animate-spin' : 'bg-emerald-400'}`}></span>
      <span>{CURRENT_APP_VERSION}</span>
      {statusText && (
        <span className="text-[10px] font-sans font-medium opacity-90">({statusText})</span>
      )}
    </button>
  );
}

export default function AutoUpdater() {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [initialBuild, setInitialBuild] = useState(null);

  const applyUpdate = () => {
    setIsUpdating(true);
    if ('caches' in window) {
      caches.keys().then(names => Promise.all(names.map(n => caches.delete(n)))).finally(() => {
        window.location.reload();
      });
    } else {
      window.location.reload();
    }
  };

  const checkVersion = async () => {
    try {
      const res = await fetch(`/api/version?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' }
      });
      if (!res.ok) return;
      const data = await res.json();
      const currentBuild = data.build || data.version;

      if (!initialBuild) {
        setInitialBuild(currentBuild);
      } else if (currentBuild && currentBuild !== initialBuild) {
        setUpdateAvailable(true);
        // If user is not typing in a form input, auto-update smoothly without waiting
        const isUserTyping = ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName);
        if (!isUserTyping) {
          applyUpdate();
        }
      }
    } catch {}

    // Check SW updates in background
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready
        .then(reg => reg.update())
        .catch(() => {});
    }
  };

  useEffect(() => {
    checkVersion();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkVersion();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', checkVersion);

    // Periodic check every 30 seconds
    const intervalId = setInterval(checkVersion, 30000);

    // When Service Worker updates in background
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        const isUserTyping = ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName);
        if (!isUserTyping) {
          applyUpdate();
        } else {
          setUpdateAvailable(true);
        }
      });
    }

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', checkVersion);
      clearInterval(intervalId);
    };
  }, [initialBuild]);

  if (!updateAvailable) return null;

  const isTechnician = typeof window !== 'undefined' && 
    !window.location.pathname.toLowerCase().includes('dashboard') && 
    !window.location.pathname.toLowerCase().includes('boss') &&
    !window.location.pathname.toLowerCase().includes('admin');

  return (
    <aside
      aria-label="App update available"
      onClick={applyUpdate}
      className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 text-white px-5 py-3 rounded-2xl shadow-2xl flex items-center gap-3 cursor-pointer hover:scale-105 active:scale-95 transition-all text-xs sm:text-sm font-bold border border-emerald-300/40 animate-bounce whitespace-nowrap"
      dir={isTechnician ? 'ltr' : 'rtl'}
    >
      <RefreshCw className={`w-4 h-4 flex-shrink-0 ${isUpdating ? 'animate-spin' : ''}`} />
      <span>
        {isTechnician
          ? (isUpdating ? 'Updating app...' : '🚀 New update available! Tap to reload')
          : (isUpdating ? 'جاري تطبيق التحديث...' : '🚀 تحديث جديد متوفر! اضغط هنا للتحديث')}
      </span>
    </aside>
  );
}
