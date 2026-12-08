import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Search, Filter, Calendar, MapPin, CheckCircle, ChevronDown,
  Download, Printer, Trash2, Eye, User, Bug, Clock, BarChart3,
  QrCode, RefreshCw, Layers, ShieldCheck, Share2, Sparkles, AlertCircle, Building, Loader2, FileText, KeyRound, AlertTriangle, History, Pencil
} from 'lucide-react';
import QRCode from 'qrcode';
import { TREATMENTS, TECHNICIANS } from '../constants/treatments';
import { shareReportVoucherImage, downloadReportVoucherPNG } from '../utils/reportCanvasGenerator';
import { getJeddahDateString } from '../utils/localDate';
import { formatJeddahDateTimeNoSeconds } from '../utils/localDate';

export default function BossDashboard({ onSelectReport }) {
  const [reports, setReports] = useState([]);
  const [activeView, setActiveView] = useState('main');
  const [stats, setStats] = useState(null);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [isExportingCSV, setIsExportingCSV] = useState(false);
  const [downloadingReport, setDownloadingReport] = useState(null);
  const [sharingReport, setSharingReport] = useState(null);
  const observerRef = useRef(null);

  // Filters
  const [period, setPeriod] = useState('all'); // 'all', 'today', 'week', 'month', 'custom'
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedTreatment, setSelectedTreatment] = useState('all');
  const [selectedRemarks, setSelectedRemarks] = useState('all'); // 'all', 'customer', 'results', 'any'
  const [selectedTechnician, setSelectedTechnician] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  // Debounce search input by 300ms: eliminates up to 90% of redundant server calls
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Selected customer drilldown
  const [selectedCustomerFilter, setSelectedCustomerFilter] = useState('');

  // QR Code for technicians mobile access
  const [showQrModal, setShowQrModal] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [showCredentials, setShowCredentials] = useState(false);
  const [credentialRole, setCredentialRole] = useState('technician');
  const [credentialUsername, setCredentialUsername] = useState('');
  const [credentialPassword, setCredentialPassword] = useState('');
  const [credentialMessage, setCredentialMessage] = useState('');
  const [savingCredentials, setSavingCredentials] = useState(false);
  const [reportPendingDelete, setReportPendingDelete] = useState(null);
  const [reportForAssignment, setReportForAssignment] = useState(null);
  const [assignmentCustomerId, setAssignmentCustomerId] = useState('');
  const [assignmentCustomerSearch, setAssignmentCustomerSearch] = useState('');
  const [assignmentCustomers, setAssignmentCustomers] = useState([]);
  const [assignmentMode, setAssignmentMode] = useState('existing');
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerLocation, setNewCustomerLocation] = useState('');
  const [savingAssignment, setSavingAssignment] = useState(false);
  const [customerHistoryReport, setCustomerHistoryReport] = useState(null);
  const [customerHistoryReports, setCustomerHistoryReports] = useState([]);
  const [loadingCustomerHistory, setLoadingCustomerHistory] = useState(false);
  const [loadingMoreCustomerHistory, setLoadingMoreCustomerHistory] = useState(false);
  const [customerHistoryPage, setCustomerHistoryPage] = useState(1);
  const [customerHistoryHasMore, setCustomerHistoryHasMore] = useState(false);

  // Build query parameters for fetching reports
  const buildQueryParams = (targetPage = 1, withLimit = true) => {
    const params = new URLSearchParams();
    if (period !== 'custom') {
      params.append('period', period);
    } else {
      if (startDate) params.append('startDate', startDate);
      if (endDate) params.append('endDate', endDate);
    }
    if (selectedTreatment !== 'all') params.append('treatment', selectedTreatment);
    if (selectedRemarks !== 'all') params.append('remarks', selectedRemarks);
    if (selectedTechnician !== 'all') params.append('technician', selectedTechnician);
    params.append('linkStatus', activeView === 'pending' ? 'pending_assignment' : 'confirmed,manually_corrected');
    if (selectedCustomerFilter) params.append('customer', selectedCustomerFilter);
    if (debouncedSearch.trim()) params.append('search', debouncedSearch.trim());

    if (withLimit) {
      params.append('limit', '18');
      params.append('page', String(targetPage));
    }
    return params;
  };

  // Fetch reports based on active filters (resets to page 1)
  const fetchReports = async () => {
    setLoading(true);
    setPage(1);
    try {
      const params = buildQueryParams(1, true);
      const res = await fetch(`/api/reports?${params.toString()}`);
      const data = await res.json();

      if (data && data.reports) {
        setReports(data.reports);
        setTotalCount(data.total);
        setHasMore(data.hasMore);
      } else if (Array.isArray(data)) {
        setReports(data);
        setTotalCount(data.length);
        setHasMore(false);
      }

      // Also refresh stats
      const statsRes = await fetch('/api/stats');
      const statsData = await statsRes.json();
      setStats(statsData);

    } catch (err) {
      console.error('Failed to fetch reports:', err);
    } finally {
      setLoading(false);
    }
  };

  // Load next page for infinite scrolling
  const loadMoreReports = async () => {
    if (loading || loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const params = buildQueryParams(nextPage, true);
      const res = await fetch(`/api/reports?${params.toString()}`);
      const data = await res.json();

      if (data && data.reports) {
        setReports(prev => [...prev, ...data.reports]);
        setPage(nextPage);
        setHasMore(data.hasMore);
      }
    } catch (err) {
      console.error('Failed to load more reports:', err);
    } finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    fetchReports();
  }, [activeView, period, startDate, endDate, selectedTreatment, selectedRemarks, selectedTechnician, selectedCustomerFilter, debouncedSearch]);

  // Infinite scroll intersection observer: triggers when user scrolls near the bottom
  useEffect(() => {
    if (!hasMore || loading || loadingMore) return;

    const observer = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) {
        loadMoreReports();
      }
    }, {
      rootMargin: '250px',
      threshold: 0.1
    });

    const target = observerRef.current;
    if (target) {
      observer.observe(target);
    }

    return () => {
      if (target) observer.unobserve(target);
    };
  }, [hasMore, loading, loadingMore, page, activeView, period, startDate, endDate, selectedTreatment, selectedRemarks, selectedTechnician, selectedCustomerFilter, debouncedSearch]);

  useEffect(() => {
    if (!reportForAssignment || assignmentMode !== 'existing' || assignmentCustomerSearch.trim().length < 2) {
      setAssignmentCustomers([]);
      return undefined;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/customers?q=${encodeURIComponent(assignmentCustomerSearch.trim())}&limit=20`, {
          signal: controller.signal,
          cache: 'no-store'
        });
        if (!response.ok) throw new Error('Could not search customers');
        setAssignmentCustomers(await response.json());
      } catch (error) {
        if (error.name !== 'AbortError') console.error('Failed to search customers:', error);
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [reportForAssignment, assignmentMode, assignmentCustomerSearch]);

  // Generate QR Code with current origin for technicians
  useEffect(() => {
    const url = window.location.origin + '/';
    QRCode.toDataURL(url, { width: 280, margin: 2 }, (err, url) => {
      if (!err) setQrDataUrl(url);
    });
  }, []);

  // Delete a report
  const handleDeleteReport = async () => {
    if (!reportPendingDelete) return;
    try {
      const res = await fetch(`/api/reports/${reportPendingDelete.id}`, { method: 'DELETE' });
      if (res.ok) {
        setReports(prev => prev.filter(r => r.id !== reportPendingDelete.id));
        setReportPendingDelete(null);
        fetchReports();
      }
    } catch (err) {
      alert('فشل في حذف التقرير: ' + err.message);
    }
  };

  const openAssignment = report => {
    setReportForAssignment(report);
    setAssignmentCustomerId(report.customer_id ? String(report.customer_id) : '');
    setAssignmentCustomerSearch('');
    setAssignmentMode('existing');
    setNewCustomerName(report.customer_name || '');
    setNewCustomerLocation(report.location || '');
  };

  const openCustomerHistory = async report => {
    setCustomerHistoryReport(report);
    setCustomerHistoryReports([]);
    setCustomerHistoryPage(1);
    setCustomerHistoryHasMore(false);
    setLoadingCustomerHistory(true);
    try {
      const params = new URLSearchParams({
        linkStatus: 'confirmed,manually_corrected',
        limit: '12',
        page: '1'
      });
      if (report.customer_id) {
        params.set('customerId', String(report.customer_id));
      } else {
        params.set('customer', report.customer_name || '');
      }
      const response = await fetch(`/api/reports?${params.toString()}`, { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not load customer reports');
      setCustomerHistoryReports(Array.isArray(data) ? data : (data.reports || []));
      setCustomerHistoryHasMore(Boolean(data.hasMore));
    } catch (error) {
      console.error('Failed to load customer reports:', error);
      alert('فشل تحميل تقارير العميل: ' + error.message);
    } finally {
      setLoadingCustomerHistory(false);
    }
  };

  const loadMoreCustomerHistory = async () => {
    if (!customerHistoryReport || loadingMoreCustomerHistory || !customerHistoryHasMore) return;
    setLoadingMoreCustomerHistory(true);
    try {
      const params = new URLSearchParams({
        linkStatus: 'confirmed,manually_corrected',
        limit: '12',
        page: String(customerHistoryPage + 1)
      });
      if (customerHistoryReport.customer_id) {
        params.set('customerId', String(customerHistoryReport.customer_id));
      } else {
        params.set('customer', customerHistoryReport.customer_name || '');
      }
      const response = await fetch(`/api/reports?${params.toString()}`, { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not load more customer reports');
      const nextReports = Array.isArray(data) ? data : (data.reports || []);
      setCustomerHistoryReports(previous => [...previous, ...nextReports]);
      setCustomerHistoryPage(previous => previous + 1);
      setCustomerHistoryHasMore(Boolean(data.hasMore));
    } catch (error) {
      console.error('Failed to load more customer reports:', error);
      alert('فشل تحميل المزيد من تقارير العميل: ' + error.message);
    } finally {
      setLoadingMoreCustomerHistory(false);
    }
  };

  const saveAssignment = async event => {
    event.preventDefault();
    if (!reportForAssignment) return;
    setSavingAssignment(true);
    try {
      let targetCustomerId = assignmentCustomerId || null;
      if (assignmentMode === 'new') {
        const customerResponse = await fetch('/api/customers', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: newCustomerName,
            location: newCustomerLocation,
          })
        });
        const customerData = await customerResponse.json();
        if (!customerResponse.ok) throw new Error(customerData.error || 'Could not create customer');
        targetCustomerId = customerData.customer.id;
      }

      const response = await fetch(`/api/reports/${reportForAssignment.id}/customer`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_id: targetCustomerId,
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not update customer link');
      setReportForAssignment(null);
      fetchReports();
    } catch (error) {
      alert('فشل تحديث ربط العميل: ' + error.message);
    } finally {
      setSavingAssignment(false);
    }
  };

  const saveCredentials = async (event) => {
    event.preventDefault();
    setSavingCredentials(true);
    setCredentialMessage('');
    try {
      const response = await fetch('/api/auth/credentials', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: credentialRole,
          username: credentialUsername,
          password: credentialPassword
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not update credentials');
      setCredentialMessage('تم تحديث بيانات الدخول بنجاح');
      setCredentialPassword('');
    } catch (error) {
      setCredentialMessage(error.message);
    } finally {
      setSavingCredentials(false);
    }
  };

  // Export to CSV (exports all records matching current filters)
  const exportToCSV = async () => {
    setIsExportingCSV(true);
    try {
      const params = buildQueryParams(1, false);
      const res = await fetch(`/api/reports?${params.toString()}`);
      const data = await res.json();
      const exportList = Array.isArray(data) ? data : (data.reports || []);

      if (exportList.length === 0) {
        alert('لا توجد تقارير للتصدير');
        return;
      }
      const headers = [
        'رقم التقرير',
        'التاريخ',
        'اسم العميل',
        'الموقع / الحي',
        'نوع المكافحة',
        'اسم الفني',
        'المستلم / الموقع',
        'النتائج والملاحظات',
        'ملاحظات العميل'
      ];
      const rows = exportList.map(r => [
        r.report_number,
        r.date,
        `"${(r.customer_name || '').replace(/"/g, '""')}"`,
        `"${(r.location || '').replace(/"/g, '""')}"`,
        `"${(r.treatments || []).map(getTreatmentLabel).join('; ')}"`,
        `"${(r.technician_name || '').replace(/"/g, '""')}"`,
        `"${(r.customer_name_sign || '').replace(/"/g, '""')}"`,
        `"${(r.results_remarks || '').replace(/"/g, '""')}"`,
        `"${(r.customer_remarks || '').replace(/"/g, '""')}"`
      ]);

      const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `تقارير_منطقة_الأمان_${getJeddahDateString()}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      console.error('Failed to export CSV:', err);
      alert('فشل تصدير ملف الإكسيل: ' + err.message);
    } finally {
      setIsExportingCSV(false);
    }
  };

  // Treatment label helper
  const getTreatmentLabel = (id) => {
    const t = TREATMENTS.find(x => x.id === id);
    return t ? t.ar : id;
  };

  const handleShareReport = async (report) => {
    setSharingReport(report);
    try {
      await shareReportVoucherImage(report);
    } catch (err) {
      console.error('Failed to share voucher image:', err);
      alert('فشلت مشاركة صورة السند: ' + (err.message || 'خطأ غير معروف'));
    } finally {
      setSharingReport(null);
    }
  };

  const handleDownloadReport = async (report) => {
    setDownloadingReport(report);
    try {
      await downloadReportVoucherPNG(report);
    } catch (err) {
      console.error('Failed to download voucher image:', err);
      alert('فشل تحميل صورة السند: ' + (err.message || 'خطأ غير معروف'));
    } finally {
      setDownloadingReport(null);
    }
  };

  // Unique customers from all reports for quick customer pills
  const topCustomers = useMemo(() => {
    if (!stats || !stats.customerVisits) return [];
    return Object.entries(stats.customerVisits)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);
  }, [stats]);

  return (
    <div className="space-y-6 pb-12">
      
      {/* Top Banner & Quick Controls */}
      <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-emerald-950 rounded-3xl p-6 text-white shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-white/10 rounded-full text-xs font-semibold text-emerald-300 mb-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>لوحة تحكم الإدارة العامة</span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
            {activeView === 'pending' ? 'التقارير بانتظار ربط العميل' : 'سجل زيارات وتقارير مكافحة الحشرات'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 mt-1">
            متابعة فورية لزيارات الفنيين، فرز حسب التاريخ أو نوع المكافحة أو الحي، وتصدير التقارير
          </p>
        </div>

        <div className="flex items-center flex-wrap gap-2.5">
          <button
            onClick={() => setShowQrModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition-all border border-white/15 backdrop-blur-md"
            title="رمز QR لفتح التطبيق على جوال الفنيين"
          >
            <QrCode className="w-4 h-4 text-emerald-400" />
            <span>رمز QR لجوال الفني</span>
          </button>

          <button
            onClick={() => {
              setShowCredentials(true);
              setCredentialMessage('');
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition-all border border-white/15 backdrop-blur-md"
          >
            <KeyRound className="w-4 h-4 text-emerald-400" />
            <span>بيانات الدخول</span>
          </button>

          <button
            onClick={exportToCSV}
            disabled={isExportingCSV}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-bold transition-all shadow-md shadow-emerald-900/30"
          >
            {isExportingCSV ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            <span>{isExportingCSV ? 'جاري التصدير...' : 'تصدير إكسيل (CSV)'}</span>
          </button>

          <button
            onClick={fetchReports}
            className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-all border border-white/15"
            title="تحديث البيانات"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl p-2 border border-slate-200 shadow-sm flex gap-2">
        <button
          type="button"
          onClick={() => {
            setActiveView('main');
            setSearchQuery('');
          }}
          className={`flex-1 rounded-xl px-4 py-3 text-sm font-bold transition-colors ${
            activeView === 'main' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          التقارير المعتمدة
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveView('pending');
            setSearchQuery('');
          }}
          className={`flex-1 rounded-xl px-4 py-3 text-sm font-bold transition-colors ${
            activeView === 'pending' ? 'bg-amber-500 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          التقارير بانتظار ربط العميل
        </button>
      </div>

      {/* KPI Stats Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Total Reports */}
        <div
          onClick={() => setPeriod('all')}
          className={`cursor-pointer rounded-2xl p-4 sm:p-5 border transition-all flex items-center justify-between ${
            period === 'all'
              ? 'bg-blue-50 border-blue-500 ring-2 ring-blue-500/20'
              : 'bg-white border-slate-200 hover:border-blue-300 shadow-sm'
          }`}
        >
          <div>
            <p className="text-xs font-bold text-slate-500 uppercase">إجمالي الزيارات</p>
            <h3 className="text-2xl sm:text-3xl font-black text-slate-900 mt-1">
              {stats?.totals?.total || reports.length}
            </h3>
          </div>
          <div className="w-12 h-12 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center">
            <Layers className="w-6 h-6" />
          </div>
        </div>

        {/* Today's Visits */}
        <div
          onClick={() => setPeriod('today')}
          className={`cursor-pointer rounded-2xl p-4 sm:p-5 border transition-all flex items-center justify-between ${
            period === 'today'
              ? 'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-500/20'
              : 'bg-white border-slate-200 hover:border-emerald-300 shadow-sm'
          }`}
        >
          <div>
            <p className="text-xs font-bold text-emerald-700 uppercase">زيارات اليوم</p>
            <h3 className="text-2xl sm:text-3xl font-black text-emerald-700 mt-1">
              {stats?.totals?.today ?? 0}
            </h3>
          </div>
          <div className="w-12 h-12 bg-emerald-100 text-emerald-700 rounded-2xl flex items-center justify-center">
            <Calendar className="w-6 h-6" />
          </div>
        </div>

        {/* This Week's Visits */}
        <div
          onClick={() => setPeriod('week')}
          className={`cursor-pointer rounded-2xl p-4 sm:p-5 border transition-all flex items-center justify-between ${
            period === 'week'
              ? 'bg-purple-50 border-purple-500 ring-2 ring-purple-500/20'
              : 'bg-white border-slate-200 hover:border-purple-300 shadow-sm'
          }`}
        >
          <div>
            <p className="text-xs font-bold text-purple-700 uppercase">هذا الأسبوع</p>
            <h3 className="text-2xl sm:text-3xl font-black text-purple-700 mt-1">
              {stats?.totals?.week ?? 0}
            </h3>
          </div>
          <div className="w-12 h-12 bg-purple-100 text-purple-700 rounded-2xl flex items-center justify-center">
            <Clock className="w-6 h-6" />
          </div>
        </div>

        {/* This Month's Visits */}
        <div
          onClick={() => setPeriod('month')}
          className={`cursor-pointer rounded-2xl p-4 sm:p-5 border transition-all flex items-center justify-between ${
            period === 'month'
              ? 'bg-amber-50 border-amber-500 ring-2 ring-amber-500/20'
              : 'bg-white border-slate-200 hover:border-amber-300 shadow-sm'
          }`}
        >
          <div>
            <p className="text-xs font-bold text-amber-700 uppercase">هذا الشهر</p>
            <h3 className="text-2xl sm:text-3xl font-black text-amber-700 mt-1">
              {stats?.totals?.month ?? 0}
            </h3>
          </div>
          <div className="w-12 h-12 bg-amber-100 text-amber-700 rounded-2xl flex items-center justify-center">
            <BarChart3 className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Customer Quick History Drilldown Pills */}
      {topCustomers.length > 0 && (
        <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-slate-500 flex items-center gap-1.5 ml-1">
            <User className="w-3.5 h-3.5 text-blue-600" />
            <span>سجل زيارات العملاء الأكثر تكراراً:</span>
          </span>

          {topCustomers.map(([custName, count]) => (
            <button
              key={custName}
              onClick={() => {
                setSelectedCustomerFilter(prev => prev === custName ? '' : custName);
              }}
              className={`text-xs px-3 py-1.5 rounded-xl font-bold transition-all flex items-center gap-1.5 ${
                selectedCustomerFilter === custName
                  ? 'bg-blue-600 text-white shadow-sm ring-2 ring-blue-500/30'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
              }`}
            >
              <span>{custName}</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                selectedCustomerFilter === custName ? 'bg-blue-800 text-white' : 'bg-slate-200 text-slate-800'
              }`}>
                {count} زيارة
              </span>
            </button>
          ))}

          {selectedCustomerFilter && (
            <button
              onClick={() => setSelectedCustomerFilter('')}
              className="text-xs text-rose-600 hover:text-rose-700 font-bold px-2 py-1"
            >
              إلغاء الفلترة ✕
            </button>
          )}
        </div>
      )}

      {/* Comprehensive Filtering & Categorization Toolbar */}
      <div className="bg-white rounded-3xl p-5 shadow-sm border border-slate-200 space-y-4">
        
        {/* Row 1: Search Bar & Period Tabs */}
        <div className="flex flex-col lg:flex-row gap-4 items-stretch lg:items-center justify-between">
          
          {/* Live Search */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-3.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث باسم العميل ..."
              className="w-full pl-4 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute left-3 top-3 text-xs text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            )}
          </div>

          {/* Time Filter Tabs */}
          <div className="flex items-center bg-slate-100 p-1 rounded-xl self-start lg:self-auto overflow-x-auto max-w-full">
            {[
              { id: 'all', label: 'الكل' },
              { id: 'today', label: 'اليوم' },
              { id: 'week', label: 'الأسبوع' },
              { id: 'month', label: 'الشهر' },
              { id: 'custom', label: 'تحديد فترة' },
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => setPeriod(tab.id)}
                className={`text-xs font-bold px-3.5 py-2 rounded-lg transition-all whitespace-nowrap ${
                  period === tab.id
                    ? 'bg-white text-emerald-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

        </div>

        {/* Row 2: Custom Date Range (when period === 'custom') */}
        {period === 'custom' && (
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl flex flex-wrap items-center gap-3 text-xs font-semibold">
            <span>من تاريخ:</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-mono"
            />
            <span>إلى تاريخ:</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-mono"
            />
          </div>
        )}

        {/* Row 3: Categorize By Treatment & Location & Technician Dropdowns */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
          
          {/* Categorize by Treatment Type */}
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1 flex items-center gap-1.5">
              <Bug className="w-3.5 h-3.5 text-emerald-600" />
              <span>تصنيف حسب نوع المكافحة:</span>
            </label>
            <select
              value={selectedTreatment}
              onChange={(e) => setSelectedTreatment(e.target.value)}
              className="w-full text-xs font-semibold px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            >
              <option value="all">جميع أنواع المكافحة</option>
              {TREATMENTS.map(t => (
                <option key={t.id} value={t.id}>
                  {t.ar}
                </option>
              ))}
            </select>
          </div>

          {/* Filter by Remarks (Direct & Clear) */}
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1 flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-blue-600" />
              <span>ملاحظات التقارير:</span>
            </label>
            <select
              value={selectedRemarks}
              onChange={(e) => setSelectedRemarks(e.target.value)}
              className="w-full text-xs font-semibold px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            >
              <option value="all">جميع التقارير (الكل)</option>
              <option value="customer">تقارير بها ملاحظات العميل</option>
              <option value="results">تقارير بها ملاحظات الفني</option>
              <option value="any">تقارير بها أي ملاحظات مسجلة</option>
            </select>
          </div>

          {/* Filter by Technician */}
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1 flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-purple-600" />
              <span>فرز حسب الفني:</span>
            </label>
            <select
              value={selectedTechnician}
              onChange={(e) => setSelectedTechnician(e.target.value)}
              className="w-full text-xs font-semibold px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500/20"
            >
              <option value="all">جميع الفنيين</option>
              {TECHNICIANS.map(t => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

        </div>

      </div>

      {/* Reports Count Header */}
      <div className="flex items-center justify-between px-2">
        <h3 className="text-sm font-bold text-slate-700 flex items-center gap-2">
          <span>نتائج الفرز:</span>
          <span className="font-mono bg-slate-200 text-slate-800 px-2.5 py-0.5 rounded-full text-xs font-black">
            {reports.length} {totalCount > reports.length ? `من أصل ${totalCount}` : ''} تقرير
          </span>
        </h3>

        {(selectedTreatment !== 'all' || selectedRemarks !== 'all' || selectedTechnician !== 'all' || period !== 'all' || searchQuery || selectedCustomerFilter) && (
          <button
            onClick={() => {
              setPeriod('all');
              setSelectedTreatment('all');
              setSelectedRemarks('all');
              setSelectedTechnician('all');
              setSelectedCustomerFilter('');
              setSearchQuery('');
            }}
            className="text-xs text-rose-600 hover:text-rose-700 font-bold"
          >
            إعادة تعيين الفلاتر
          </button>
        )}
      </div>

      {/* Reports List Cards / Table */}
      {loading ? (
        <div className="bg-white rounded-3xl p-12 text-center border border-slate-200 shadow-sm">
          <div className="w-8 h-8 border-3 border-emerald-600 border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
          <p className="text-sm text-slate-500 font-medium">جاري تحميل التقارير...</p>
        </div>
      ) : reports.length === 0 ? (
        <div className="bg-white rounded-3xl p-12 text-center border border-slate-200 shadow-sm space-y-3">
          <div className="w-14 h-14 bg-slate-100 text-slate-400 rounded-2xl flex items-center justify-center mx-auto">
            <AlertCircle className="w-7 h-7" />
          </div>
          <h4 className="text-base font-bold text-slate-800">لا توجد تقارير مطابقة للفلاتر المحددة</h4>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            جرب تغيير فترة التاريخ، أو اختيار نوع علاج آخر، أو مسح نص البحث.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {reports.map((report) => (
            <div
              key={report.id}
              className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm hover:shadow-lg transition-all hover:border-emerald-300 flex flex-col justify-between"
            >
              <div>
                {/* Header: Report # and Date */}
                <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-3">
                  <div className="flex items-center justify-end gap-2 w-full" dir="ltr">
                    <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5 text-right bg-slate-100 border border-slate-200 rounded-lg px-2.5 py-1" dir="ltr" title={report.technician_created_at ? 'Technician phone time' : 'Server time'}>
                      <Clock className="w-3.5 h-3.5 text-emerald-600" />
                      <span>{formatJeddahDateTimeNoSeconds(report.technician_created_at || report.created_at)}</span>
                    </span>
                    <span className="font-mono text-xs font-black text-red-600 bg-red-50 border border-red-200 px-2 py-0.5 rounded-lg">
                      #{report.report_number}
                    </span>
                  </div>

                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                    report.customer_link_status === 'pending_assignment'
                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                      : report.customer_link_status === 'manually_corrected'
                        ? 'bg-blue-50 text-blue-700 border-blue-200'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  }`}>
                    {report.customer_link_status === 'pending_assignment'
                      ? 'بانتظار ربط العميل'
                      : report.customer_link_status === 'manually_corrected'
                        ? 'تم تصحيحه'
                        : 'مرتبط'}
                  </span>
                </div>

                {/* Customer & Location */}
                <div className="mb-3">
                  <h4 className="text-base font-black text-slate-900 tracking-tight flex items-center gap-1.5">
                    <Building className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                    <span className="truncate">{report.customer_name}</span>
                  </h4>

                  <div className="flex items-center justify-between text-xs text-slate-500 mt-1">
                    <p className="flex items-center gap-1 font-medium">
                      <MapPin className="w-3.5 h-3.5 text-blue-500 flex-shrink-0" />
                      <span>{report.location}</span>
                    </p>
                    {report.customer_phone && (
                      <span className="font-mono text-[11px] text-emerald-700 font-semibold bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-100" dir="ltr">
                        {report.customer_phone}
                      </span>
                    )}
                  </div>
                </div>

                {/* Treatments Badges */}
                <div className="mb-3">
                  <span className="text-[11px] font-bold text-slate-400 block mb-1.5">نوع المكافحة:</span>
                  <div className="flex flex-wrap gap-1">
                    {(report.treatments || []).map((tId) => {
                      const tObj = TREATMENTS.find(x => x.id === tId);
                      return (
                        <span
                          key={tId}
                          className="text-[11px] font-semibold px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-100"
                        >
                          {tObj ? tObj.ar : tId}
                        </span>
                      );
                    })}
                  </div>
                </div>

                {/* Remarks preview if present */}
                {report.results_remarks && (
                  <div className="mb-3 bg-slate-50 rounded-xl p-2.5 text-xs text-slate-600 font-mono line-clamp-2 border border-slate-100">
                    {report.results_remarks}
                  </div>
                )}

                {/* Technician & Signatures Status */}
                <div className="flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100">
                  <span className="font-semibold text-slate-700 flex items-center gap-1">
                    <User className="w-3 h-3 text-slate-400" />
                    الفني: <strong className="text-slate-900">{report.technician_name}</strong>
                  </span>

                  <span className="text-[11px] font-medium text-emerald-600 flex items-center gap-1">
                    <CheckCircle className="w-3 h-3" />
                    توقيع معتمد
                  </span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="pt-4 mt-4 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-5 gap-2">
                <button
                  onClick={() => activeView === 'pending' ? openAssignment(report) : openCustomerHistory(report)}
                  aria-label={activeView === 'pending' ? 'ربط العميل' : 'عرض تقارير العميل'}
                  title={activeView === 'pending' ? 'ربط العميل' : 'عرض تقارير العميل'}
                  className={`h-10 w-full text-xs font-bold rounded-xl transition-colors border flex items-center justify-center ${
                    activeView === 'pending'
                      ? 'bg-amber-500 hover:bg-amber-600 text-white border-amber-500'
                      : 'bg-white hover:bg-blue-50 text-blue-700 border-blue-200'
                  }`}
                >
                  {activeView === 'pending' ? <User className="w-3.5 h-3.5" /> : <History className="w-3.5 h-3.5" />}
                </button>
                <button
                  onClick={() => onSelectReport(report)}
                  aria-label="معاينة السند"
                  title="معاينة السند"
                  className="h-10 w-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl transition-all flex items-center justify-center shadow-xs"
                >
                  <Eye className="w-3.5 h-3.5" />
                </button>

                <button
                  onClick={() => handleShareReport(report)}
                  disabled={sharingReport?.id === report.id || downloadingReport?.id === report.id}
                  aria-label="مشاركة التقرير"
                  className="h-10 w-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold rounded-xl transition-colors flex items-center justify-center shadow-xs"
                  title="مشاركة صورة السند عبر الواتساب أو التطبيقات"
                >
                  {sharingReport?.id === report.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Share2 className="w-3.5 h-3.5" />
                  )}
                </button>

                <button
                  onClick={() => handleDownloadReport(report)}
                  disabled={sharingReport?.id === report.id || downloadingReport?.id === report.id}
                  aria-label="تحميل التقرير"
                  className="h-10 w-full bg-slate-100 hover:bg-slate-200 text-slate-700 disabled:opacity-60 text-xs font-bold rounded-xl transition-colors flex items-center justify-center shadow-xs border border-slate-200"
                  title="تحميل صورة السند كملف PNG"
                >
                  {downloadingReport?.id === report.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                </button>

                <button
                  onClick={() => setReportPendingDelete(report)}
                  aria-label="حذف التقرير"
                  className="h-10 w-full text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors border border-transparent hover:border-rose-100 flex items-center justify-center"
                  title="حذف التقرير"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

            </div>
          ))}
        </div>
      )}

      {/* Infinite Scroll Trigger & Load Status */}
      {!loading && reports.length > 0 && (
        <div className="pt-2 pb-4">
          {hasMore && (
            <div
              ref={observerRef}
              className="py-6 flex flex-col items-center justify-center text-slate-500 text-xs font-medium bg-white/70 rounded-2xl border border-dashed border-slate-200"
            >
              <div className="w-6 h-6 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin mb-2" />
              <span>جاري تحميل المزيد من الزيارات تلقائياً عند التمرير...</span>
              <button
                type="button"
                onClick={loadMoreReports}
                disabled={loadingMore}
                className="mt-2 text-xs font-bold text-emerald-700 hover:text-emerald-800 underline"
              >
                اضغط هنا للتحميل الفوري
              </button>
            </div>
          )}

          {!hasMore && totalCount > 0 && (
            <div className="py-4 text-center text-xs font-bold text-slate-400 bg-slate-100/70 rounded-2xl border border-slate-200/60">
              ✓ تم عرض جميع الزيارات بالكامل ({totalCount} تقرير)
            </div>
          )}
        </div>
      )}

      {/* QR Code Modal for Mobile Linking */}
      {reportPendingDelete && (
        <div className="fixed inset-0 z-[60] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4" dir="rtl">
          <div className="w-full max-w-sm bg-white rounded-3xl shadow-2xl border border-slate-200 p-6 text-center">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mb-4">
              <AlertTriangle className="w-7 h-7" />
            </div>
            <h2 className="text-lg font-black text-slate-900">حذف التقرير؟</h2>
            <p className="text-sm text-slate-500 mt-2 leading-relaxed">
              هل أنت متأكد من حذف التقرير رقم
              <span className="font-mono font-black text-rose-600 mx-1" dir="ltr">
                #{reportPendingDelete.report_number}
              </span>
              ؟
              <br />
              لا يمكن التراجع عن هذا الإجراء.
            </p>
            <div className="grid grid-cols-2 gap-3 mt-6">
              <button
                type="button"
                onClick={() => setReportPendingDelete(null)}
                className="py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm transition-colors"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleDeleteReport}
                className="py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-sm transition-colors"
              >
                حذف التقرير
              </button>
            </div>
          </div>
        </div>
      )}

      {reportForAssignment && (
        <div className="fixed inset-0 z-[70] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4" dir="rtl">
          <form onSubmit={saveAssignment} className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-black text-slate-900">تعديل ربط العميل</h2>
                <p className="text-xs text-slate-500 mt-1">اختر عميلًا آخر لربط هذا التقرير به.</p>
              </div>
              <button type="button" onClick={() => setReportForAssignment(null)} className="text-slate-400 hover:text-slate-700 text-xl">×</button>
            </div>
            <label className="block text-sm font-bold mb-1.5">العميل الصحيح</label>
            <div className="grid grid-cols-2 gap-2 mb-3">
              <button type="button" onClick={() => setAssignmentMode('existing')} className={`py-2 rounded-xl text-xs font-bold ${assignmentMode === 'existing' ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
                عميل موجود
              </button>
              <button type="button" onClick={() => setAssignmentMode('new')} className={`py-2 rounded-xl text-xs font-bold ${assignmentMode === 'new' ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
                عميل جديد
              </button>
            </div>
            {assignmentMode === 'existing' ? (
              <>
                <input
                  value={assignmentCustomerSearch}
                  onChange={event => {
                    setAssignmentCustomerSearch(event.target.value);
                    setAssignmentCustomerId('');
                  }}
                  placeholder="ابحث باسم العميل أو الكود أو الموقع..."
                  className="w-full h-11 rounded-xl border-2 border-slate-300 bg-slate-50 px-3 text-sm mb-2"
                />
                <div className="max-h-36 overflow-y-auto space-y-1 mb-3">
                  {assignmentCustomers.map(customer => (
                    <button
                      type="button"
                      key={customer.id}
                      onClick={() => {
                        setAssignmentCustomerId(String(customer.id));
                        setAssignmentCustomerSearch(`${customer.customer_name} (${customer.customer_code})`);
                        setAssignmentCustomers([]);
                      }}
                      className={`w-full text-right px-3 py-2 rounded-xl border text-xs ${String(customer.id) === assignmentCustomerId ? 'border-emerald-500 bg-emerald-50' : 'border-slate-200 bg-white hover:bg-slate-50'}`}
                    >
                      <strong className="block">{customer.customer_name}</strong>
                      <span className="text-slate-500">{customer.customer_code}{customer.location ? ` — ${customer.location}` : ''}</span>
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <div className="space-y-2 mb-3">
                <input value={newCustomerName} onChange={event => setNewCustomerName(event.target.value)} placeholder="اسم العميل الجديد" required className="w-full h-11 rounded-xl border-2 border-slate-300 bg-slate-50 px-3 text-sm" />
                <input value={newCustomerLocation} onChange={event => setNewCustomerLocation(event.target.value)} placeholder="الموقع / الفرع" className="w-full h-11 rounded-xl border-2 border-slate-300 bg-slate-50 px-3 text-sm" />
              </div>
            )}
            <div className="grid grid-cols-2 gap-3 mt-5">
              <button type="button" onClick={() => setReportForAssignment(null)} className="py-3 rounded-xl bg-slate-100 text-slate-700 font-bold">إلغاء</button>
              <button type="submit" disabled={savingAssignment} className="py-3 rounded-xl bg-emerald-600 text-white font-bold disabled:opacity-60">
                {savingAssignment ? 'جارٍ الحفظ...' : 'حفظ الربط'}
              </button>
            </div>
          </form>
        </div>
      )}

      {customerHistoryReport && (
        <div className="fixed inset-0 z-[65] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4" dir="rtl">
          <div className="w-full max-w-2xl max-h-[85vh] overflow-hidden bg-white rounded-3xl shadow-2xl border border-slate-200">
            <div className="flex items-start justify-between gap-4 p-6 border-b border-slate-100">
              <div>
                <h2 className="text-lg font-black text-slate-900">تقارير العميل</h2>
                <p className="text-sm text-slate-500 mt-1">{customerHistoryReport.customer_name}</p>
              </div>
              <button type="button" onClick={() => setCustomerHistoryReport(null)} className="text-slate-400 hover:text-slate-700 text-xl" aria-label="إغلاق">×</button>
            </div>

            <div className="p-6 overflow-y-auto max-h-[62vh]">
              {loadingCustomerHistory ? (
                <div className="py-10 text-center text-sm text-slate-500">جاري تحميل التقارير...</div>
              ) : customerHistoryReports.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-500">لا توجد تقارير مرتبطة بهذا العميل.</div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {customerHistoryReports.map(report => (
                    <div key={report.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                      <button
                        type="button"
                        onClick={() => onSelectReport(report)}
                        className="block w-full bg-slate-100"
                        aria-label={`معاينة التقرير ${report.report_number}`}
                        title="معاينة التقرير"
                      >
                        {report.report_image ? (
                          <img
                            src={report.report_image}
                            alt={`صورة التقرير ${report.report_number}`}
                            className="h-36 w-full object-cover"
                            loading="lazy"
                          />
                        ) : (
                          <div className="h-36 flex items-center justify-center text-xs text-slate-400">
                            لا توجد صورة للتقرير
                          </div>
                        )}
                      </button>
                      <div className="flex items-center justify-between gap-2 p-3">
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 truncate">#{report.report_number}</p>
                          <p className="text-xs text-slate-500 mt-1 truncate">
                            {formatJeddahDateTimeNoSeconds(report.technician_created_at || report.created_at)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setCustomerHistoryReport(null);
                            openAssignment(report);
                          }}
                          className="h-9 w-9 shrink-0 rounded-xl border border-blue-200 bg-white text-blue-700 hover:bg-blue-50 flex items-center justify-center"
                          aria-label="تعديل ربط العميل"
                          title="تعديل ربط العميل"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-6 border-t border-slate-100">
              <div className="flex gap-2">
                {customerHistoryHasMore && (
                  <button
                    type="button"
                    onClick={loadMoreCustomerHistory}
                    disabled={loadingMoreCustomerHistory}
                    className="flex-1 py-3 rounded-xl bg-emerald-600 text-white font-bold disabled:opacity-60"
                  >
                    {loadingMoreCustomerHistory ? 'جاري التحميل...' : 'تحميل المزيد'}
                  </button>
                )}
                <button type="button" onClick={() => setCustomerHistoryReport(null)} className="flex-1 py-3 rounded-xl bg-slate-100 text-slate-700 font-bold">
                  إغلاق
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showCredentials && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4" dir="rtl">
          <form onSubmit={saveCredentials} className="w-full max-w-md bg-white rounded-3xl shadow-2xl p-6 text-slate-900">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg font-black">تغيير بيانات الدخول</h2>
              <button type="button" onClick={() => setShowCredentials(false)} className="text-slate-400 hover:text-slate-700 text-xl">×</button>
            </div>
            <label className="block text-sm font-bold mb-1.5">الحساب</label>
            <select
              value={credentialRole}
              onChange={event => setCredentialRole(event.target.value)}
              className="w-full h-11 rounded-xl border-2 border-slate-400 bg-slate-50 text-slate-900 mb-4 focus:border-emerald-500 focus:bg-white focus:ring-emerald-500"
            >
              <option value="technician">حساب الفني</option>
              <option value="boss">حساب الإدارة</option>
            </select>
            <label className="block text-sm font-bold mb-1.5">اسم المستخدم الجديد</label>
            <input
              value={credentialUsername}
              onChange={event => setCredentialUsername(event.target.value)}
              minLength={3}
              required
              className="w-full h-11 rounded-xl border-2 border-slate-400 bg-slate-50 px-3 text-slate-900 mb-4 focus:border-emerald-500 focus:bg-white focus:ring-emerald-500"
            />
            <label className="block text-sm font-bold mb-1.5">كلمة المرور الجديدة</label>
            <input
              type="password"
              value={credentialPassword}
              onChange={event => setCredentialPassword(event.target.value)}
              minLength={8}
              required
              className="w-full h-11 rounded-xl border-2 border-slate-400 bg-slate-50 px-3 text-slate-900 focus:border-emerald-500 focus:bg-white focus:ring-emerald-500"
            />
            <p className="text-xs text-slate-500 mt-2">يجب أن تتكون كلمة المرور من 8 أحرف على الأقل.</p>
            {credentialMessage && <p className="text-sm font-bold mt-3 text-emerald-700">{credentialMessage}</p>}
            <button
              type="submit"
              disabled={savingCredentials}
              className="mt-5 w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-bold py-3"
            >
              {savingCredentials ? 'جاري الحفظ...' : 'حفظ بيانات الدخول'}
            </button>
          </form>
        </div>
      )}

      {showQrModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-sm w-full text-center shadow-2xl border border-slate-200">
            <h3 className="text-lg font-black text-slate-900 mb-1">
              امسح الكود لفتح النموذج على الجوال
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              يمكن للفني مسح هذا الكود بكاميرا الجوال للدخول فوراً وإدخال التقارير الميدانية.
            </p>

            <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 inline-block mb-4">
              {qrDataUrl && <img src={qrDataUrl} alt="QR Code" className="w-60 h-60 mx-auto" />}
            </div>

            <button
              onClick={() => setShowQrModal(false)}
              className="w-full py-2.5 px-4 bg-slate-900 text-white font-bold rounded-xl text-xs hover:bg-slate-800 transition-colors"
            >
              إغلاق
            </button>
          </div>
        </div>
      )}

    </div>
  );
}
