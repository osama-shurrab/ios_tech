import React, { useState, useEffect, useRef } from 'react';
import confetti from 'canvas-confetti';
import {
  FileText, Calendar, User, MapPin, CheckSquare, Square,
  Send, AlertCircle, Check, Plus, Sparkles, Building, UserPlus, HelpCircle,
  Download, Loader2, Share2
} from 'lucide-react';
import SignaturePad from './SignaturePad';
import PictureReportOverlay from './PictureReportOverlay';
import { shareReportVoucherImage, downloadReportVoucherPNG } from '../utils/reportCanvasGenerator';
import { TREATMENTS, TECHNICIANS } from '../constants/treatments';
import { getJeddahDateString } from '../utils/localDate';
import { createClientRequestId, saveOfflineReport, deleteOfflineReport, requestBackgroundSync } from '../utils/offlineDb';
import { syncPendingReports } from '../utils/syncManager';

// Levenshtein similarity calculation (0 = completely different, 1 = exact match)
function calculateSimilarity(str1, str2) {
  const s1 = (str1 || '').toLowerCase().trim();
  const s2 = (str2 || '').toLowerCase().trim();
  if (!s1 || !s2) return 0;
  if (s1 === s2) return 1;
  if (s1.includes(s2) || s2.includes(s1)) return 0.85;

  const m = s1.length;
  const n = s2.length;
  const dp = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (s1[i - 1] === s2[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1];
      } else {
        dp[i][j] = 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
      }
    }
  }
  const dist = dp[m][n];
  const maxLen = Math.max(m, n);
  return 1 - dist / maxLen;
}

export default function TechnicianReportForm({ onReportCreated }) {
  // Form state
  const [reportNumber, setReportNumber] = useState('');
  const [date, setDate] = useState(() => getJeddahDateString());
  const [customerName, setCustomerName] = useState('');
  const [customerId, setCustomerId] = useState(null);
  const [location, setLocation] = useState('');
  const [selectedTreatments, setSelectedTreatments] = useState(['insect_spray']);
  const [treatmentOther, setTreatmentOther] = useState('');
  const [resultsRemarks, setResultsRemarks] = useState('');
  const [customerRemarks, setCustomerRemarks] = useState('');
  const [technicianName, setTechnicianName] = useState(TECHNICIANS[0] || 'SANOH');
  const [technicianSignature, setTechnicianSignature] = useState('');
  const [customerNameSign, setCustomerNameSign] = useState('');
  const [customerSignature, setCustomerSignature] = useState('');
  const [photos, setPhotos] = useState([]);

  // Existing customers for auto-suggest
  const [existingCustomers, setExistingCustomers] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successReport, setSuccessReport] = useState(null);
  const [showNewCustomerModal, setShowNewCustomerModal] = useState(false);
  const [isDownloadingVoucher, setIsDownloadingVoucher] = useState(false);
  const [isSharingVoucher, setIsSharingVoucher] = useState(false);
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => {
      setIsOnline(false);
      setExistingCustomers([]);
      setCustomerId(null);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Computed matching against known customers
  const trimmedCustomer = customerName.trim();
  const exactCustomer = existingCustomers.find(
    c => c.customer_name.trim().toLowerCase() === trimmedCustomer.toLowerCase()
  );

  const similarCustomers = (isOnline && !exactCustomer && trimmedCustomer.length >= 2)
    ? existingCustomers
        .map(c => ({
          ...c,
          score: calculateSimilarity(trimmedCustomer, c.customer_name)
        }))
        .filter(c => c.score >= 0.45)
        .sort((a, b) => b.score - a.score)
        .slice(0, 3)
    : [];

  const fetchNextReportNumber = async () => {
    try {
      const res = await fetch('/api/next-report-number', { cache: 'no-store' });
      if (!res.ok) throw new Error('Failed to fetch serial (' + res.status + ')');
      const data = await res.json();
      if (data.nextNumber) {
        setReportNumber(data.nextNumber);
        setIsOnline(true);
      }
    } catch (err) {
      console.error('Error fetching report number:', err);
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setIsOnline(false);
      }
    }
  };

  // Fetch the next serial and auto-recover connectivity state on online/focus/visibility.
  useEffect(() => {
    fetchNextReportNumber();
    const recoverOnline = () => {
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        setIsOnline(true);
        fetchNextReportNumber();
      }
    };
    const handleVis = () => {
      if (document.visibilityState === 'visible') recoverOnline();
    };
    window.addEventListener('online', recoverOnline);
    window.addEventListener('focus', recoverOnline);
    document.addEventListener('visibilitychange', handleVis);
    return () => {
      window.removeEventListener('online', recoverOnline);
      window.removeEventListener('focus', recoverOnline);
      document.removeEventListener('visibilitychange', handleVis);
    };
  }, []);

  // Search only a small, capped set of customers after the technician types.
  useEffect(() => {
    setCustomerId(null);
    if (!isOnline || trimmedCustomer.length < 2) {
      setExistingCustomers([]);
      return undefined;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/customers?q=${encodeURIComponent(trimmedCustomer)}&limit=20`, {
          signal: controller.signal,
          cache: 'no-store'
        });
        if (!response.ok) throw new Error('Customer search failed');
        const data = await response.json();
        setExistingCustomers(Array.isArray(data) ? data : []);
      } catch (error) {
        if (error.name !== 'AbortError') {
          console.error('Error searching customers:', error);
          setExistingCustomers([]);
          setCustomerId(null);
        }
      }
    }, 300);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [trimmedCustomer, isOnline]);

  const checkServerConnectivity = async () => {
    if (!navigator.onLine) {
      setIsOnline(false);
      return false;
    }

    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 4000);
    try {
      const response = await fetch('/api/auth/me', {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal
      });
      if (!response.ok) throw new Error('Server session check failed');
      setIsOnline(true);
      return true;
    } catch {
      setIsOnline(false);
      return false;
    } finally {
      window.clearTimeout(timeout);
    }
  };

  // Treatment toggle
  const toggleTreatment = (id) => {
    setSelectedTreatments(prev => {
      if (prev.includes(id)) {
        return prev.filter(t => t !== id);
      } else {
        return [...prev, id];
      }
    });
  };

  // Actual submission execution (Instant Offline-First)
  const doSubmit = async (overrideCustomerName) => {
    setIsSubmitting(true);
    setErrorMessage('');

    const targetCustomerName = (overrideCustomerName || customerName).trim();

    if (!targetCustomerName) {
      setErrorMessage('Customer Name is required.');
      setIsSubmitting(false);
      return;
    }
    if (!location.trim()) {
      setErrorMessage('Location / Area is required.');
      setIsSubmitting(false);
      return;
    }
    if (selectedTreatments.length === 0) {
      setErrorMessage('Please select at least one Type of Treatment.');
      setIsSubmitting(false);
      return;
    }
    if (!technicianName || !technicianName.trim()) {
      setErrorMessage('Technician Name is required. Please select a technician.');
      setIsSubmitting(false);
      return;
    }
    if (!technicianSignature || !technicianSignature.trim()) {
      setErrorMessage('Technician Signature is required. Please tap "Tap to sign" to provide technician signature.');
      setIsSubmitting(false);
      return;
    }

    if (!customerSignature || !customerSignature.trim()) {
      setErrorMessage('Customer Signature is required. Please tap "Tap to sign" to provide customer signature.');
      setIsSubmitting(false);
      return;
    }

    try {
      const clientRequestId = createClientRequestId();
      const resolvedCustomerId = customerId || exactCustomer?.id || null;
      const shouldAttemptOnline = typeof navigator === 'undefined' ? true : Boolean(navigator.onLine);
      const offlineSerial = reportNumber || String(Math.floor(1000 + Math.random() * 4000));

      const payload = {
        client_request_id: clientRequestId,
        technician_created_at: new Date().toISOString(),
        report_number: shouldAttemptOnline ? (reportNumber || offlineSerial) : offlineSerial,
        date,
        customer_name: targetCustomerName,
        customer_phone: '',
        location,
        customer_id: resolvedCustomerId,
        customer_link_status: (shouldAttemptOnline || resolvedCustomerId) ? 'confirmed' : 'pending_assignment',
        treatments: selectedTreatments,
        treatment_other: treatmentOther,
        results_remarks: resultsRemarks,
        customer_remarks: customerRemarks,
        technician_name: technicianName,
        technician_signature: technicianSignature,
        customer_name_sign: (customerNameSign && customerNameSign.trim()) || targetCustomerName,
        customer_signature: customerSignature,
        photos
      };

      // 1. INSTANT SAVE TO INDEXEDDB FIRST (takes ~5ms).
      // Guarantees the report is safely on disk before any network operations or app switching.
      const savedOffline = await saveOfflineReport(payload);

      let finalReport = {
        ...payload,
        id: `offline-${savedOffline.localId}`,
        sync_status: 'pending'
      };

      // 2. If browser is online, attempt direct upload with a realistic 12-second cellular timeout
      if (shouldAttemptOnline) {
        try {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 12000);

          const res = await fetch('/api/reports', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify(payload),
            signal: controller.signal
          });
          clearTimeout(timeoutId);

          const data = await res.json().catch(() => ({}));
          if ((res.ok || data?.duplicate) && data.report) {
            // Server confirmed upload! Remove from offline queue
            await deleteOfflineReport(savedOffline.localId).catch(() => {});
            setIsOnline(true);
            finalReport = { ...data.report, sync_status: 'synced' };
          } else {
            throw new Error(data?.error || ('Server responded with ' + res.status));
          }
        } catch (netErr) {
          console.warn('[TechnicianForm] Direct upload did not complete yet, queued for immediate background retry:', netErr.message);
          requestBackgroundSync();
          // Kick off immediate background retry without blocking the technician success screen
          syncPendingReports().catch(() => {});
        }
      } else {
        requestBackgroundSync();
      }

      // 3. Immediately show the success screen with confetti!
      try {
        confetti({
          particleCount: 80,
          spread: 70,
          origin: { y: 0.6 }
        });
      } catch (err) {}

      setSuccessReport(finalReport);
      if (onReportCreated) onReportCreated(finalReport);

    } catch (err) {
      setErrorMessage(err.message || 'Error submitting report');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Form submission with required validation
  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');

    if (!customerName.trim()) {
      setErrorMessage('Customer Name is required.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (!location.trim()) {
      setErrorMessage('Location / Area is required.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (selectedTreatments.length === 0) {
      setErrorMessage('Please select at least one Type of Treatment.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (!technicianName || !technicianName.trim()) {
      setErrorMessage('Technician Name is required. Please select a technician.');
      return;
    }
    if (!technicianSignature || !technicianSignature.trim()) {
      setErrorMessage('Technician Signature is required. Please tap "Tap to sign" to provide technician signature.');
      return;
    }

    if (!customerSignature || !customerSignature.trim()) {
      setErrorMessage('Customer Signature is required. Please tap "Tap to sign" to provide customer signature.');
      return;
    }

    doSubmit();
  };

  const handleShareVoucher = async () => {
    if (!successReport) return;
    setIsSharingVoucher(true);
    try {
      await shareReportVoucherImage(successReport);
    } catch (err) {
      console.error('Failed to share voucher:', err);
      alert('Failed to share voucher image: ' + (err.message || 'Unknown error'));
    } finally {
      setIsSharingVoucher(false);
    }
  };

  const handleDownloadVoucher = async () => {
    if (!successReport) return;
    setIsDownloadingVoucher(true);
    try {
      await downloadReportVoucherPNG(successReport);
    } catch (err) {
      console.error('Failed to download voucher:', err);
      alert('Failed to download voucher image: ' + (err.message || 'Unknown error'));
    } finally {
      setIsDownloadingVoucher(false);
    }
  };

  const handleCreateAnother = () => {
    setSuccessReport(null);
    setShowNewCustomerModal(false);
    setResultsRemarks('');
    setCustomerRemarks('');
    setTechnicianSignature('');
    setCustomerNameSign('');
    setCustomerSignature('');
    setCustomerName('');
    setCustomerId(null);
    setLocation('');
    setSelectedTreatments(['insect_spray']);
    setPhotos([]);

    fetchNextReportNumber();
  };

  // Success Screen (English Only)
  if (successReport) {
    const isPendingOffline = successReport.sync_status === 'pending';
    return (
      <div className="max-w-xl mx-auto bg-white rounded-3xl p-6 sm:p-8 shadow-xl border border-emerald-100 text-center animate-fade-in" dir="ltr">
        <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-sm">
          <Check className="w-10 h-10 stroke-[2.5]" />
        </div>
        <h2 className="text-2xl font-black text-slate-900 mb-1">
          {isPendingOffline ? 'Report Saved Offline' : 'Service Report Submitted!'}
        </h2>
        <p className="text-sm text-slate-500 mb-6">
          {isPendingOffline
            ? 'The report is saved on this device and will upload when internet returns. Management can assign the customer if needed.'
            : `Report #${successReport.report_number} has been recorded into the system successfully.`}
        </p>

        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-left mb-6 text-sm space-y-2">
          {!isPendingOffline && (
            <div className="flex justify-between">
              <span className="text-slate-500 font-medium">Report Serial #:</span>
              <span className="font-mono font-bold text-red-600">#{successReport.report_number}</span>
            </div>
          )}
          {isPendingOffline && (
            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
              Customer linking status: Pending management assignment
            </div>
          )}
          <div className="flex justify-between">
            <span className="text-slate-500 font-medium">Customer:</span>
            <span className="font-bold text-slate-900">{successReport.customer_name}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500 font-medium">Location:</span>
            <span className="font-semibold text-slate-800">{successReport.location}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500 font-medium">Technician:</span>
            <span className="font-semibold text-emerald-700">{successReport.technician_name}</span>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="space-y-3">
          {!isPendingOffline && (
            <>
              <button
                onClick={handleShareVoucher}
                disabled={isSharingVoucher || isDownloadingVoucher}
                className="w-full py-4 px-4 bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 hover:from-emerald-700 hover:to-teal-800 active:scale-[0.99] disabled:opacity-60 text-white font-black text-sm sm:text-base rounded-2xl shadow-xl shadow-emerald-700/25 transition-all flex items-center justify-center gap-2.5"
              >
                {isSharingVoucher ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span>Preparing Voucher Image...</span>
                  </>
                ) : (
                  <>
                    <Share2 className="w-5 h-5" />
                    <span>Share Voucher Image (WhatsApp / Share)</span>
                  </>
                )}
              </button>

              <button
                onClick={handleDownloadVoucher}
                disabled={isSharingVoucher || isDownloadingVoucher}
                className="w-full py-2.5 px-4 bg-slate-100 hover:bg-slate-200 active:bg-slate-300 disabled:opacity-60 text-slate-700 font-bold text-xs sm:text-sm rounded-xl transition-all flex items-center justify-center gap-2 border border-slate-200"
              >
                {isDownloadingVoucher ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Downloading...</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4 text-slate-500" />
                    <span>Download Voucher (PNG File)</span>
                  </>
                )}
              </button>
            </>
          )}

          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              onClick={() => onReportCreated && onReportCreated(successReport, true)}
              className="flex-1 py-3 px-4 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl transition-all flex items-center justify-center gap-2 text-sm"
            >
              <FileText className="w-4 h-4" />
              <span>View Official Voucher</span>
            </button>
            <button
              onClick={handleCreateAnother}
              className="flex-1 py-3 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl transition-all flex items-center justify-center gap-2 text-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Create Another Report</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // English-only Form
  return (
    <div className="max-w-2xl mx-auto pb-12" dir="ltr">
      {/* Mobile Header Banner */}
      <div className="bg-gradient-to-r from-emerald-800 via-teal-800 to-slate-900 rounded-2xl sm:rounded-3xl p-4 sm:p-6 text-white shadow-lg mb-5 sm:mb-6 flex items-center justify-between gap-3 sm:gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-base sm:text-xl md:text-2xl font-black tracking-tight leading-tight">
            Safety Zone Pest Control
          </h1>
          <p className="text-[11px] sm:text-xs text-emerald-200 font-medium mt-0.5">
            Service Report
          </p>
        </div>

        {/* Compact Responsive Serial Number Badge */}
        <div className="flex-shrink-0 text-center bg-white text-slate-900 rounded-xl sm:rounded-2xl px-2.5 py-1 sm:px-3.5 sm:py-1.5 shadow-sm border border-slate-100">
          <span className="block text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-slate-400 leading-tight mb-0.5">
            Report No
          </span>
          <span className="text-sm sm:text-base font-black text-red-600 font-mono tracking-wider leading-none">
            {isOnline ? `#${reportNumber || '...'}` : ''}
          </span>
        </div>
      </div>

      {errorMessage && (
        <div className="mb-6 p-4 bg-rose-50 border border-rose-200 rounded-2xl flex items-center gap-3 text-rose-700 text-sm font-semibold animate-shake">
          <AlertCircle className="w-5 h-5 flex-shrink-0 text-rose-500" />
          <span>{errorMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        
        {/* Section 1: Customer & Visit Details */}
        <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-sm border border-slate-200 space-y-4">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
            <Calendar className="w-4 h-4 text-emerald-600" />
            <span>Visit & Customer Details</span>
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Service Date */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Service Date <span className="text-red-500">*</span>
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
                className="w-full h-11 sm:h-12 px-3.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              />
            </div>

            {/* Report Serial # (Not Editable by Technician) */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Report Serial #
              </label>
              <div
                className="w-full h-11 sm:h-12 px-3.5 bg-slate-100/90 border border-slate-200 rounded-xl text-sm font-mono font-bold text-red-600 flex items-center select-none cursor-not-allowed"
              >
                #{reportNumber || '...'}
              </div>
            </div>
          </div>

          {/* Customer Name */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="customer-name-input" className="block text-xs font-bold text-slate-700">
                Customer Name <span className="text-red-500">*</span>
              </label>
              {exactCustomer && (
                <span className="text-[11px] font-bold text-emerald-600 flex items-center gap-1">
                  <Check className="w-3.5 h-3.5" /> Existing Customer
                </span>
              )}
            </div>
            <div className="relative">
              <input
                id="customer-name-input"
                type="text"
                list="customers-list"
                value={customerName}
                onChange={(e) => {
                  const val = e.target.value;
                  setCustomerName(val);
                  setCustomerId(null);
                  // Auto-fill location if exact customer matched and location is empty
                  const matched = existingCustomers.find(
                    c => c.customer_name.trim().toLowerCase() === val.trim().toLowerCase()
                  );
                  if (isOnline && matched && matched.location && !location) {
                    setLocation(matched.location);
                  }
                  if (isOnline && matched?.id) setCustomerId(matched.id);
                }}
                placeholder="e.g., Waad Academy"
                required
                className="w-full h-11 sm:h-12 px-3.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              />
              <datalist id="customers-list">
                {isOnline && existingCustomers.map((c, idx) => (
                  <option key={idx} value={c.customer_name} />
                ))}
              </datalist>
            </div>

            {/* Technician-friendly status feedback */}
            {isOnline && exactCustomer ? (
              <div className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-emerald-700 bg-emerald-50/70 px-2.5 py-1 rounded-lg border border-emerald-200/80">
                <Check className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                <span>
                  Customer on file: <strong>{exactCustomer.customer_name}</strong>{exactCustomer.location ? ` (${exactCustomer.location})` : ''}
                </span>
              </div>
            ) : isOnline && similarCustomers.length > 0 ? (
              <div className="mt-2 p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-1.5">
                <div className="text-slate-500 font-medium flex items-center gap-1.5">
                  <HelpCircle className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                  <span>Did you mean an existing customer?</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {similarCustomers.map((sim, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        setCustomerName(sim.customer_name);
                        setCustomerId(sim.id || null);
                        if (!location && sim.location) setLocation(sim.location);
                      }}
                      className="px-2.5 py-1 bg-white hover:bg-emerald-50 hover:border-emerald-300 text-slate-800 hover:text-emerald-900 font-semibold border border-slate-200 rounded-lg text-xs transition-colors flex items-center gap-1 shadow-2xs"
                    >
                      <span>{sim.customer_name}</span>
                      {sim.location && <span className="text-[10px] text-slate-400">({sim.location})</span>}
                    </button>
                  ))}
                </div>
              </div>
            ) : isOnline && trimmedCustomer.length >= 2 ? (
              <div className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500 font-medium">
                <UserPlus className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                <span>First-time customer</span>
              </div>
            ) : null}
          </div>

          {/* Location / Area */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Location / Area <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g., Obhur"
              required
              className="w-full h-11 sm:h-12 px-3.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
            />
          </div>

        </div>

        {/* Section 2: Type of Treatment */}
        <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-sm border border-slate-200">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <CheckSquare className="w-4 h-4 text-emerald-600" />
              <span>Type of Treatment</span>
              <span className="text-red-500">*</span>
            </h2>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {TREATMENTS.map((item) => {
              const selected = selectedTreatments.includes(item.id);
              return (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => toggleTreatment(item.id)}
                  className={`p-3.5 rounded-2xl border text-left transition-all flex items-center justify-between h-14 ${
                    selected
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-950 font-black shadow-xs ring-2 ring-emerald-500/20'
                      : 'border-slate-200 bg-slate-50/50 hover:bg-slate-100 text-slate-800 font-bold'
                  }`}
                >
                  <span className="text-sm truncate mr-1.5">{item.en}</span>
                  {selected ? (
                    <CheckSquare className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                  ) : (
                    <Square className="w-4 h-4 text-slate-300 flex-shrink-0" />
                  )}
                </button>
              );
            })}
          </div>

          {/* If 'other' is selected */}
          {selectedTreatments.includes('other') && (
            <div className="mt-3 pt-3 border-t border-slate-100">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Specify Other Treatment:
              </label>
              <input
                type="text"
                value={treatmentOther}
                onChange={(e) => setTreatmentOther(e.target.value)}
                placeholder="Enter details of other treatment..."
                className="w-full h-11 sm:h-12 px-3.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </div>
          )}
        </div>

        {/* Section 3: Results & Remarks */}
        <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-sm border border-slate-200 space-y-4">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
            <FileText className="w-4 h-4 text-emerald-600" />
            <span>Results & Remarks</span>
          </h2>

          {/* Results and Remarks */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Technician Results & Remarks
            </label>
            <textarea
              rows="3"
              value={resultsRemarks}
              onChange={(e) => setResultsRemarks(e.target.value)}
              placeholder="e.g., Spray Sports Complex building, All Perimeter Bath Rooms..."
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium resize-none focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
            ></textarea>
          </div>

          {/* Customer Remarks */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Customer Remarks & Instructions
            </label>
            <textarea
              rows="3"
              value={customerRemarks}
              onChange={(e) => setCustomerRemarks(e.target.value)}
              placeholder="e.g., Use medicine fepronil and chlorpyrifos then put gel and powder..."
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium resize-none focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
            ></textarea>
          </div>
        </div>

        {/* Section 4: Technician Sign-off */}
        <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-sm border border-slate-200 space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <User className="w-4 h-4 text-emerald-600" />
              <span>Technician Sign-Off</span>
            </h2>
          </div>

          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-1.5">
                  <User className="w-4 h-4 text-emerald-600" />
                  <span>Select Technician</span>
                  <span className="text-red-500">*</span>
                </label>
                <span className="text-xs text-emerald-700 font-extrabold bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                  {technicianName || 'None selected'}
                </span>
              </div>

              {/* Big, Easy-to-Tap Technician Selection Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {TECHNICIANS.map((tech) => {
                  const isSelected = technicianName === tech;
                  return (
                    <button
                      type="button"
                      key={tech}
                      onClick={() => setTechnicianName(tech)}
                      className={`py-3.5 px-3 rounded-2xl font-black text-sm sm:text-base tracking-wider transition-all flex items-center justify-center gap-1.5 shadow-xs ${
                        isSelected
                          ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/25 ring-2 ring-emerald-500 scale-[1.02]'
                          : 'bg-slate-50 border border-slate-200 text-slate-700 hover:bg-slate-100 hover:border-slate-300 active:scale-95'
                      }`}
                    >
                      {isSelected && <Check className="w-4 h-4 text-white stroke-[3]" />}
                      <span>{tech}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <SignaturePad
              label="Technician Signature"
              placeholderTitle="Tap to sign"
              onSave={setTechnicianSignature}
              initialData={technicianSignature}
              canvasHeight="h-36 sm:h-44"
              required
            />
          </div>
        </div>

        {/* Section 5: Customer Review & Official Service Report Sign-Off */}
        <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-sm border border-slate-200 space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-base sm:text-lg font-black text-slate-900 flex items-center gap-2">
              <FileText className="w-5 h-5 text-emerald-600" />
              <span>Customer Review & Signature</span>
            </h2>
          </div>

          {/* Official Report Sheet Preview */}
          <div className="border border-slate-200 rounded-2xl overflow-hidden bg-slate-50/50 p-2 sm:p-3">
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2 px-1">
              Official Service Report Preview
            </div>

            <PictureReportOverlay
              reportNumber={reportNumber}
              date={date}
              customerName={customerName}
              location={location}
              selectedTreatments={selectedTreatments}
              treatmentOther={treatmentOther}
              resultsRemarks={resultsRemarks}
              customerRemarks={customerRemarks}
              technicianName={technicianName}
              technicianSignature={technicianSignature}
              customerNameSign={customerNameSign}
              customerSignature={customerSignature}
            />
          </div>

          {/* Customer Signer Name (Input) & Signature Pad */}
          <div className="pt-2 space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Customer / Representative Name <span className="text-slate-400 font-normal text-[11px]">(Optional - defaults to Customer Name)</span>
              </label>
              <input
                type="text"
                value={customerNameSign}
                onChange={(e) => setCustomerNameSign(e.target.value)}
                placeholder="Leave blank to use customer name, or enter signer's name"
                className="w-full px-4 py-3 bg-slate-50 border border-slate-300 rounded-2xl text-slate-900 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500"
              />
            </div>

            {/* Customer Signature */}
            <SignaturePad
              label="Customer Signature"
              placeholderTitle="Tap to sign"
              onSave={setCustomerSignature}
              initialData={customerSignature}
              canvasHeight="h-40 sm:h-48"
              required
            />
          </div>
        </div>

        {/* Submit Button */}
        <div className="pt-4 space-y-3">
          {errorMessage && (
            <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl flex items-center gap-3 text-rose-700 text-sm font-semibold animate-shake">
              <AlertCircle className="w-5 h-5 flex-shrink-0 text-rose-500" />
              <span>{errorMessage}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-4 px-6 bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white font-extrabold text-base rounded-2xl shadow-xl shadow-emerald-700/20 hover:shadow-emerald-700/30 transition-all flex items-center justify-center gap-3 disabled:opacity-50 active:scale-[0.99]"
          >
            {isSubmitting ? (
              <>
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                <span>Submitting Service Report...</span>
              </>
            ) : (
              <>
                <Send className="w-5 h-5" />
                <span>Submit Service Report</span>
              </>
            )}
          </button>
        </div>

      </form>

      {/* New Customer Confirmation Modal - Clean & Technician-Friendly */}
      {showNewCustomerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white w-full max-w-sm rounded-3xl p-6 shadow-2xl border border-slate-100 space-y-4 animate-scaleUp">
            
            {/* Friendly Icon & Question */}
            <div className="text-center">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto mb-3 border border-emerald-100 shadow-xs">
                <UserPlus className="w-6 h-6 stroke-[2]" />
              </div>
              <h3 className="text-lg font-bold text-slate-900">
                First-time customer?
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                This name is not in your customer list yet.
              </p>
            </div>

            {/* Name Display Card */}
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 text-center">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-0.5">
                New Customer Name
              </span>
              <span className="text-base font-extrabold text-slate-900 break-words">
                "{customerName.trim()}"
              </span>
            </div>

            {/* If similar customer exists */}
            {isOnline && similarCustomers.length > 0 && (
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 space-y-2 text-left">
                <div className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                  <HelpCircle className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                  <span>Did you mean an existing customer?</span>
                </div>
                <div className="space-y-1.5">
                  {similarCustomers.map((sim, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        setCustomerName(sim.customer_name);
                        setCustomerId(sim.id || null);
                        if (!location && sim.location) setLocation(sim.location);
                        setShowNewCustomerModal(false);
                      }}
                      className="w-full text-left p-2.5 bg-white hover:bg-emerald-50/70 border border-slate-200 hover:border-emerald-300 rounded-xl transition-all flex items-center justify-between group shadow-2xs"
                    >
                      <div className="min-w-0 pr-2">
                        <span className="block text-xs font-bold text-slate-900 truncate group-hover:text-emerald-800">
                          {sim.customer_name}
                        </span>
                        {sim.location && (
                          <span className="text-[10px] text-slate-400">
                            {sim.location}
                          </span>
                        )}
                      </div>
                      <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200 flex-shrink-0">
                        Use This
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Actions: Clear, direct buttons */}
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setShowNewCustomerModal(false);
                  setTimeout(() => {
                    const el = document.getElementById('customer-name-input');
                    if (el) el.focus();
                  }, 100);
                }}
                className="py-3 px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs sm:text-sm transition-colors text-center"
              >
                Check Name
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowNewCustomerModal(false);
                  doSubmit();
                }}
                className="py-3 px-3 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-bold text-xs sm:text-sm rounded-xl shadow-md shadow-emerald-700/20 transition-all flex items-center justify-center gap-1.5 text-center"
              >
                <Check className="w-4 h-4" />
                <span>Yes, New Customer</span>
              </button>
            </div>

          </div>
        </div>
      )}
    </div>
  );
}
