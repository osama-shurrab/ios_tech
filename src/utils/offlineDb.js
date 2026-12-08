import { enqueueNativeReport, removeNativeReport, triggerNativeSync } from './nativeSyncBridge';

const DB_NAME = 'safety-zone-offline';
const DB_VERSION = 2;
const REPORT_STORE = 'reports';
const AUTH_STORE = 'auth';

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(REPORT_STORE)) {
        const store = db.createObjectStore(REPORT_STORE, { keyPath: 'localId' });
        store.createIndex('syncStatus', 'syncStatus', { unique: false });
      }
      if (!db.objectStoreNames.contains(AUTH_STORE)) {
        db.createObjectStore(AUTH_STORE, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open offline storage'));
  });
}

function requestStore(storeName, mode, callback) {
  return openDb().then(db => new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, mode);
    const request = callback(transaction.objectStore(storeName));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Offline storage request failed'));
    transaction.oncomplete = () => db.close();
    transaction.onerror = () => reject(transaction.error || new Error('Offline storage transaction failed'));
  }));
}

export function createClientRequestId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `offline-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function requestBackgroundSync() {
  triggerNativeSync();
  if (typeof window !== 'undefined' && 'serviceWorker' in navigator && 'SyncManager' in window) {
    navigator.serviceWorker.ready
      .then(reg => reg.sync.register('safety-zone-sync-reports'))
      .catch(err => console.debug('Background sync registration skipped:', err));
  }
}

export function saveOfflineReport(payload) {
  const localId = createClientRequestId();
  const record = {
    localId,
    clientRequestId: payload.client_request_id,
    payload,
    syncStatus: 'pending',
    retryCount: 0,
    lastError: '',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    serverReport: null
  };
  return requestStore(REPORT_STORE, 'readwrite', store => store.put(record)).then(async () => {
    await enqueueNativeReport(localId, payload);
    requestBackgroundSync();
    return record;
  });
}

export function getPendingOfflineReports() {
  return getOfflineReports().then(records => {
    const list = Array.isArray(records) ? records : [];
    const now = Date.now();
    return list.filter(r => {
      if (!r || r.syncStatus === 'synced') return false;
      // If a report was marked 'syncing' more than 10 seconds ago, it was interrupted - treat it as pending
      if (r.syncStatus === 'syncing') {
        const updatedTime = r.updatedAt ? new Date(r.updatedAt).getTime() : 0;
        return (now - updatedTime) > 10000;
      }
      return true;
    });
  });
}

export function getOfflineReports() {
  return requestStore(REPORT_STORE, 'readonly', store => store.getAll());
}

export function deleteOfflineReport(localId) {
  removeNativeReport(localId);
  return openDb().then(db => new Promise((resolve, reject) => {
    const transaction = db.transaction(REPORT_STORE, 'readwrite');
    transaction.objectStore(REPORT_STORE).delete(localId);
    transaction.oncomplete = () => {
      db.close();
      resolve();
    };
    transaction.onerror = () => {
      db.close();
      reject(transaction.error || new Error('Could not remove synced offline report'));
    };
    transaction.onabort = () => {
      db.close();
      reject(transaction.error || new Error('Could not remove synced offline report'));
    };
  }));
}

export function saveOfflineSession(user) {
  if (!user || user.role !== 'technician') return Promise.resolve();
  return requestStore(AUTH_STORE, 'readwrite', store => store.put({
    key: 'technician',
    user,
    savedAt: new Date().toISOString()
  }));
}

export function getOfflineSession() {
  return requestStore(AUTH_STORE, 'readonly', store => store.get('technician'))
    .then(record => record?.user || null);
}

export function clearOfflineSession() {
  return requestStore(AUTH_STORE, 'readwrite', store => store.delete('technician'));
}

export function updateOfflineReport(localId, changes) {
  return openDb().then(db => new Promise((resolve, reject) => {
    const transaction = db.transaction(REPORT_STORE, 'readwrite');
    const store = transaction.objectStore(REPORT_STORE);
    const getRequest = store.get(localId);
    getRequest.onsuccess = () => {
      if (!getRequest.result) {
        reject(new Error('Offline report not found'));
        return;
      }
      store.put({
        ...getRequest.result,
        ...changes,
        updatedAt: new Date().toISOString()
      });
    };
    getRequest.onerror = () => reject(getRequest.error);
    transaction.oncomplete = () => {
      db.close();
      resolve();
    };
    transaction.onerror = () => reject(transaction.error);
  }));
}
