import { Capacitor, registerPlugin } from '@capacitor/core';

const OfflineSync = registerPlugin('OfflineSync');

export function isNativeApp() {
  return Capacitor.isNativePlatform();
}

export async function enqueueNativeReport(localId, payload) {
  if (!isNativeApp() || !localId || !payload) return;
  try {
    await OfflineSync.enqueueReport({ localId, payload });
  } catch (err) {
    console.warn('[NativeSync] Failed to enqueue report:', err);
  }
}

export async function removeNativeReport(localId) {
  if (!isNativeApp() || !localId) return;
  try {
    await OfflineSync.removeReport({ localId });
  } catch (err) {
    console.warn('[NativeSync] Failed to remove report from native queue:', err);
  }
}

export async function syncNativeCookie() {
  if (!isNativeApp()) return;
  try {
    await OfflineSync.syncCookie();
  } catch (err) {
    console.warn('[NativeSync] Failed to sync session cookie:', err);
  }
}

export async function clearNativeSession() {
  if (!isNativeApp()) return;
  try {
    await OfflineSync.clearSession();
  } catch (err) {
    console.warn('[NativeSync] Failed to clear native session:', err);
  }
}

export async function triggerNativeSync() {
  if (!isNativeApp()) return;
  try {
    await OfflineSync.triggerSyncNow();
  } catch (err) {
    console.warn('[NativeSync] Failed to trigger native sync:', err);
  }
}

export async function consumeNativeSyncedIds() {
  if (!isNativeApp()) return [];
  try {
    const res = await OfflineSync.consumeSyncedIds();
    return Array.isArray(res?.ids) ? res.ids : [];
  } catch (err) {
    console.warn('[NativeSync] Failed to consume synced IDs:', err);
    return [];
  }
}
