const CACHE_NAME = 'safety-zone-shell-v5';
const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/service-report-template.png',
  '/safety-zone-icon-192.png?v=2',
  '/safety-zone-icon-32.png?v=2',
  '/safety-zone-icon-512.png?v=2',
  '/safety-zone-icon.svg?v=2',
  '/apple-touch-icon.png?v=2',
  '/manifest.webmanifest?v=2'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  const url = new URL(request.url);
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/uploads/')) return;

  event.respondWith(
    fetch(request)
      .then(response => {
        const copy = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
        return response;
      })
      .catch(() => caches.match(request).then(cached => cached || caches.match('/index.html')))
  );
});

// ============================================================================
// Service Worker Background Sync (Android / PWA Native Background Sync API)
// ============================================================================
const DB_NAME = 'safety-zone-offline';
const DB_VERSION = 2;
const REPORT_STORE = 'reports';

function openIndexedDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function syncOfflineReportsInSW() {
  let db;
  try {
    db = await openIndexedDb();
  } catch (err) {
    console.warn('[SW Sync] Could not open IndexedDB:', err);
    return;
  }

  const reportsToSync = await new Promise((resolve) => {
    try {
      const tx = db.transaction(REPORT_STORE, 'readonly');
      const store = tx.objectStore(REPORT_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const all = req.result || [];
        resolve(all.filter(r => r && r.syncStatus !== 'synced'));
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });

  if (!reportsToSync || reportsToSync.length === 0) {
    db.close();
    return;
  }

  console.log('[SW Sync] Found ' + reportsToSync.length + ' report(s) to synchronize in background.');

  for (const record of reportsToSync) {
    try {
      const res = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(record.payload)
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok || (data && data.duplicate)) {
        await new Promise((resolve) => {
          try {
            const delTx = db.transaction(REPORT_STORE, 'readwrite');
            delTx.objectStore(REPORT_STORE).delete(record.localId);
            delTx.oncomplete = () => resolve();
            delTx.onerror = () => resolve();
          } catch {
            resolve();
          }
        });
        console.log('[SW Sync] Synced and removed offline report ' + record.localId);

        const allClients = await self.clients.matchAll();
        for (const client of allClients) {
          client.postMessage({
            type: 'OFFLINE_REPORT_SYNCED',
            localId: record.localId,
            report: data.report
          });
        }
      }
    } catch (fetchErr) {
      console.warn('[SW Sync] Failed to sync report ' + record.localId + ':', fetchErr);
    }
  }

  db.close();
}

self.addEventListener('sync', event => {
  if (event.tag === 'safety-zone-sync-reports' || (event.tag && event.tag.startsWith('sync'))) {
    event.waitUntil(syncOfflineReportsInSW());
  }
});

self.addEventListener('periodicsync', event => {
  if (event.tag === 'safety-zone-periodic-sync') {
    event.waitUntil(syncOfflineReportsInSW());
  }
});
