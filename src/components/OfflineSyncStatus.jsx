import React, { useState, useEffect } from 'react';
import { CloudOff } from 'lucide-react';

export default function OfflineSyncStatus() {
  const [isOnline, setIsOnline] = useState(() => 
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

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs sm:text-sm font-semibold text-amber-900 flex items-center gap-2.5 shadow-xs"
    >
      <CloudOff className="w-4 h-4 flex-shrink-0 text-amber-600" />
      <span>Offline — reports will be saved locally and sync automatically when internet returns.</span>
    </div>
  );
}
