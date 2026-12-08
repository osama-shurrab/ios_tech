import {
  deleteOfflineReport,
  getPendingOfflineReports,
  updateOfflineReport
} from './offlineDb';
import { consumeNativeSyncedIds } from './nativeSyncBridge';

let syncInProgress = false;

export async function syncPendingReports({ onChange } = {}) {
  if (typeof navigator === 'undefined') return { uploaded: 0, pending: 0 };
  if (syncInProgress) return { uploaded: 0, pending: 0 };
  syncInProgress = true;
  let uploaded = 0;

  try {
    const nativeSyncedIds = await consumeNativeSyncedIds().catch(() => []);
    for (const localId of nativeSyncedIds) {
      await deleteOfflineReport(localId).catch(() => {});
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('safety-zone-report-synced', {
          detail: { localId }
        }));
      }
    }

    if (!navigator.onLine) return { uploaded: 0, pending: 0 };

    const pending = await getPendingOfflineReports().catch(() => []);
    if (!pending || pending.length === 0) {
      onChange?.({ state: 'online', pending: 0 });
      return { uploaded: 0, pending: 0 };
    }

    onChange?.({ state: 'syncing', pending: pending.length });

    for (const record of pending) {
      await updateOfflineReport(record.localId, { syncStatus: 'syncing', lastError: '' }).catch(() => {});
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 20000);

        const response = await fetch('/api/reports', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify(record.payload),
          signal: controller.signal
        });
        clearTimeout(timeoutId);

        const data = await response.json().catch(() => ({}));
        if (response.status === 401 && typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('safety-zone-auth-expired'));
        }
        if (!response.ok && !data?.duplicate) {
          throw new Error(data?.error || ('Server responded with ' + response.status));
        }

        await deleteOfflineReport(record.localId);
        uploaded += 1;
        const finalReport = data.report || record.payload;
        onChange?.({ state: 'uploaded', report: finalReport });

        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('safety-zone-report-synced', {
            detail: { report: finalReport, localId: record.localId }
          }));
        }
      } catch (error) {
        console.warn('[SyncManager] Failed to sync ' + record.localId + ':', error.message);
        await updateOfflineReport(record.localId, {
          syncStatus: 'pending',
          retryCount: (record.retryCount || 0) + 1,
          lastError: error.message
        }).catch(() => {});
        onChange?.({ state: 'error', error, report: record });
      }
    }

    const remaining = await getPendingOfflineReports().catch(() => []);
    onChange?.({ state: remaining.length ? 'pending' : 'online', pending: remaining.length });
    return { uploaded, pending: remaining.length };
  } finally {
    syncInProgress = false;
  }
}

/**
 * Initializes global background auto-sync engine that automatically
 * flushes offline reports when returning online, on app focus, on tab visibility,
 * and on a continuous 20-second loop.
 */
export function startAutoSync({ onReportSynced } = {}) {
  if (typeof window === 'undefined') return () => {};

  const handleSync = () => {
    if (navigator.onLine) {
      syncPendingReports().catch(() => {});
    }
  };

  // Immediate sync attempt on start
  handleSync();

  // 1. Connection restored
  window.addEventListener('online', handleSync);

  // 2. Switching back to app from WhatsApp / camera / lock screen
  const handleVisibility = () => {
    if (document.visibilityState === 'visible') {
      handleSync();
    }
  };
  document.addEventListener('visibilitychange', handleVisibility);
  window.addEventListener('focus', handleSync);
  window.addEventListener('pageshow', handleSync);
  if (navigator.connection && navigator.connection.addEventListener) {
    navigator.connection.addEventListener('change', handleSync);
  }

  // 3. Continuous 20-second self-healing loop while app is open
  const intervalId = setInterval(() => {
    if (document.visibilityState === 'visible' && navigator.onLine) {
      handleSync();
    }
  }, 10000);

  // 4. Service Worker Background Sync message receiver
  const handleSwMessage = (event) => {
    if (event.data?.type === 'OFFLINE_REPORT_SYNCED') {
      console.log('[AutoSync] Received report synced from ServiceWorker:', event.data.localId);
      onReportSynced?.(event.data.report);
      window.dispatchEvent(new CustomEvent('safety-zone-report-synced', {
        detail: { report: event.data.report, localId: event.data.localId }
      }));
    }
  };
  navigator.serviceWorker?.addEventListener('message', handleSwMessage);

  return () => {
    window.removeEventListener('online', handleSync);
    document.removeEventListener('visibilitychange', handleVisibility);
    window.removeEventListener('focus', handleSync);
    window.removeEventListener('pageshow', handleSync);
    if (navigator.connection && navigator.connection.removeEventListener) {
      navigator.connection.removeEventListener('change', handleSync);
    }
    clearInterval(intervalId);
    navigator.serviceWorker?.removeEventListener('message', handleSwMessage);
  };
}
