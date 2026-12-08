import React from 'react';
import ReactDOM from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import App from './App.jsx';
import './index.css';

const API_ORIGIN = 'https://safety-zone.app';

if (Capacitor.isNativePlatform() && typeof window !== 'undefined' && typeof window.fetch === 'function') {
  const originalFetch = window.fetch.bind(window);
  window.fetch = (input, init = {}) => {
    let target = input;
    if (typeof input === 'string' && (input.startsWith('/api/') || input.startsWith('/uploads/'))) {
      target = API_ORIGIN + input;
    } else if (input instanceof Request) {
      const urlObj = new URL(input.url);
      if (urlObj.origin === window.location.origin && (urlObj.pathname.startsWith('/api/') || urlObj.pathname.startsWith('/uploads/'))) {
        target = new Request(API_ORIGIN + urlObj.pathname + urlObj.search, input);
      }
    }
    const fetchPromise = originalFetch(target, { credentials: 'include', ...init });
    const signal = init?.signal || (input instanceof Request ? input.signal : undefined);
    if (!signal) return fetchPromise;
    if (signal.aborted) return Promise.reject(new DOMException('The operation was aborted.', 'AbortError'));
    return new Promise((resolve, reject) => {
      const onAbort = () => reject(new DOMException('The operation was aborted.', 'AbortError'));
      signal.addEventListener('abort', onAbort, { once: true });
      fetchPromise.then(
        res => { signal.removeEventListener('abort', onAbort); resolve(res); },
        err => { signal.removeEventListener('abort', onAbort); reject(err); }
      );
    });
  };
} else if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js?v=2').catch(error => {
      console.error('Failed to register offline app shell:', error);
    });
  });
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
