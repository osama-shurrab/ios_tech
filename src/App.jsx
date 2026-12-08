import React, { useState, useEffect } from 'react';
import { Smartphone, Shield, LogOut } from 'lucide-react';
import TechnicianReportForm from './components/TechnicianReportForm';
import OfflineSyncStatus from './components/OfflineSyncStatus';
import BossDashboard from './components/BossDashboard';
import ReportDetailModal from './components/ReportDetailModal';
import LoginScreen from './components/LoginScreen';
import AutoUpdater from './components/AutoUpdater';
import { clearOfflineSession, getOfflineSession, saveOfflineSession } from './utils/offlineDb';
import { startAutoSync } from './utils/syncManager';
import { clearNativeSession, syncNativeCookie } from './utils/nativeSyncBridge';

export default function App() {
  // Determine current page from URL path: '/' -> technician, '/dashboard' -> boss
  const getPageFromUrl = () => {
    const path = window.location.pathname.toLowerCase();
    if (path.includes('dashboard') || path.includes('boss') || path.includes('admin')) {
      return 'boss';
    }
    return 'technician';
  };

  const [currentPage, setCurrentPage] = useState(getPageFromUrl);
  const [selectedReport, setSelectedReport] = useState(null);
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  useEffect(() => {
    const cleanupSync = startAutoSync();
    return cleanupSync;
  }, []);

  useEffect(() => {
    fetch('/api/auth/me')
      .then(async response => {
        if (response.status === 401) {
          await clearOfflineSession().catch(() => {});
          await clearNativeSession().catch(() => {});
          const err = new Error('Unauthorized');
          err.status = 401;
          throw err;
        }
        if (!response.ok) throw new Error('Server check failed');
        return response.json();
      })
      .then(data => {
        setUser(data.user);
        saveOfflineSession(data.user).catch(error => console.error('Failed to cache technician session:', error));
        syncNativeCookie().catch(() => {});
        if (data.user.role !== 'boss' && getPageFromUrl() === 'boss') {
          window.history.replaceState({}, '', '/');
          setCurrentPage('technician');
        }
      })
      .catch(async (err) => {
        if (err?.status !== 401 && getPageFromUrl() === 'technician') {
          const offlineUser = await getOfflineSession().catch(() => null);
          if (offlineUser?.role === 'technician') {
            setUser(offlineUser);
            return;
          }
        }
        setUser(null);
      })
      .finally(() => setAuthLoading(false));
  }, []);

  // Sync with browser back/forward buttons
  useEffect(() => {
    const handlePopState = () => {
      setCurrentPage(getPageFromUrl());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigateTo = (page) => {
    if (page === 'boss' && user?.role !== 'boss') return;
    setCurrentPage(page);
    const targetPath = page === 'boss' ? '/dashboard' : '/';
    window.history.pushState({}, '', targetPath);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    await clearOfflineSession().catch(() => {});
    await clearNativeSession().catch(() => {});
    setUser(null);
    setSelectedReport(null);
    window.history.replaceState({}, '', '/');
    setCurrentPage('technician');
  };

  if (authLoading) {
    return <div className="min-h-screen flex items-center justify-center text-slate-500">Loading...</div>;
  }

  if (!user) {
    return (
      <LoginScreen
        onLogin={loggedInUser => {
          setUser(loggedInUser);
          saveOfflineSession(loggedInUser).catch(error => console.error('Failed to cache technician session:', error));
          syncNativeCookie().catch(() => {});
        }}
        expectedRole={getPageFromUrl() === 'boss' ? 'boss' : 'technician'}
      />
    );
  }

  const handleReportCreated = (report, openModal = false) => {
    if (openModal) {
      setSelectedReport(report);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col font-sans" dir={currentPage === 'technician' ? 'ltr' : 'rtl'}>
      <AutoUpdater />
      
      {/* Top Navbar */}
      <nav id="app-navbar" className="sticky top-0 z-40 bg-white border-b border-slate-200 px-3 sm:px-5 py-2.5 shadow-xs print:hidden no-print">
        <div className="app-navbar-inner max-w-7xl mx-auto flex items-center justify-between gap-3">
          
          {/* Logo & Company Name */}
          <div className="app-navbar-brand flex items-center gap-3 min-w-0">
            <div className="app-navbar-mark w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 flex items-center justify-center text-white">
              <Shield className="w-5 h-5" />
            </div>
            <div className="app-navbar-brand-copy min-w-0">
              {currentPage === 'technician' ? (
                <div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="app-navbar-title font-black text-slate-900 text-base leading-tight">
                      Safety Zone
                    </span>
                    <span className="app-navbar-tag text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                      Pest Control
                    </span>
                    <span className="text-[10px] font-mono font-bold text-emerald-800 bg-emerald-100/70 px-2 py-0.5 rounded-full border border-emerald-300/60">
                      v2.4.0
                    </span>
                  </div>
                  <p className="app-navbar-subtitle text-[11px] text-slate-500 font-medium leading-none mt-1">
                    Field Technician Service Report
                  </p>
                </div>
              ) : (
                <div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="app-navbar-title font-black text-slate-900 text-sm sm:text-base leading-tight">
                      منطقة الأمان
                    </span>
                    <span className="app-navbar-tag text-[10px] sm:text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                      لمكافحة الحشرات
                    </span>
                    <span className="text-[10px] font-mono font-bold text-emerald-800 bg-emerald-100/70 px-2 py-0.5 rounded-full border border-emerald-300/60">
                      v2.4.0
                    </span>
                  </div>
                  <p className="app-navbar-subtitle text-[10px] sm:text-xs text-slate-500 font-medium leading-none mt-0.5">
                    لوحة تحكم وتقارير الإدارة
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Navigation Action - Only shown on Boss Dashboard */}
          <div className="app-navbar-actions flex items-center gap-2 flex-shrink-0 flex-nowrap">
            {currentPage === 'boss' && (
              <button
                onClick={() => navigateTo('technician')}
                aria-label="نموذج الفني الميداني"
                title="نموذج الفني الميداني"
                className="app-navbar-tech-link inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all"
              >
                <Smartphone className="w-4 h-4" />
                <span>نموذج الفني الميداني</span>
              </button>
            )}
            <button
              onClick={handleLogout}
              aria-label={currentPage === 'boss' ? 'تسجيل الخروج' : 'Sign out'}
              className="app-navbar-logout inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex-nowrap flex-shrink-0"
            >
              <LogOut className="w-4 h-4 flex-shrink-0" />
              <span className="whitespace-nowrap">{currentPage === 'boss' ? 'تسجيل الخروج' : 'Sign out'}</span>
            </button>
          </div>

        </div>
      </nav>

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-3 sm:p-6 print:hidden no-print">
        {currentPage === 'technician' ? (
          // 1. Technician Dedicated Page (English Only, No Dashboard links)
          <div>
            <OfflineSyncStatus />
            <TechnicianReportForm onReportCreated={handleReportCreated} />
            
            <div className="text-center pt-8 pb-4 text-xs text-slate-400">
              <span>Safety Zone Pest Control • Field Service Reporting</span>
            </div>
          </div>
        ) : (
          // 2. Boss Dedicated Page (Direct access from link /dashboard)
          <div>
            <BossDashboard onSelectReport={(r) => setSelectedReport(r)} />
          </div>
        )}
      </main>

      {/* Official Voucher Preview / Print Modal */}
      {selectedReport && (
        <ReportDetailModal
          report={selectedReport}
          onClose={() => setSelectedReport(null)}
        />
      )}

    </div>
  );
}
