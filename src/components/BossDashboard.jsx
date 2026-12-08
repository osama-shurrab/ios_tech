import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Search, Filter, Calendar, MapPin, CheckCircle, ChevronDown, Volume2, VolumeX,
  Download, Printer, Trash2, Eye, User, Bug, Clock, BarChart3,
  QrCode, RefreshCw, Layers, ShieldCheck, Share2, Sparkles, AlertCircle, Building, Loader2, FileText, KeyRound, AlertTriangle, Pencil, UserPlus,
  Folder, FolderOpen, ArrowRight, LayoutGrid, List, Phone
} from 'lucide-react';
import QRCode from 'qrcode';
import { TREATMENTS, TECHNICIANS } from '../constants/treatments';
import { shareReportVoucherImage, downloadReportVoucherPNG, pickCustomerExportDirectory, downloadCustomerFolderImages } from '../utils/reportCanvasGenerator';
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
  const [isExportingFolderImages, setIsExportingFolderImages] = useState(false);
  const [folderExportProgress, setFolderExportProgress] = useState(null);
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
  const [savingAssignment, setSavingAssignment] = useState(false);
  const [newPendingCount, setNewPendingCount] = useState(0);
  const [liveReportNotice, setLiveReportNotice] = useState(null);
  const fetchReportsRef = useRef(null);
  const silentRefreshRef = useRef(null);
  const pageRef = useRef(1);
  pageRef.current = page;
  const activeViewRef = useRef(activeView);
  activeViewRef.current = activeView;
  const [folders, setFolders] = useState([]);
  const [foldersLoading, setFoldersLoading] = useState(false);
  const [unlinkedCount, setUnlinkedCount] = useState(0);
  const [folderSearch, setFolderSearch] = useState('');
  const [folderSort, setFolderSort] = useState('most_reports'); // 'most_reports', 'recent', 'alpha'
  const [selectedFolder, setSelectedFolder] = useState(null);
  const selectedFolderRef = useRef(null);
  selectedFolderRef.current = selectedFolder;
  const [folderViewMode, setFolderViewMode] = useState('list'); // 'list', 'cards'
  const notificationAudioRef = useRef(null);
  const [soundEnabled, setSoundEnabled] = useState(() => {
    try {
      return localStorage.getItem('safety_zone_sound_enabled') === 'true';
    } catch {
      return false;
    }
  });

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
    if (activeView === 'folders' && selectedFolder) {
      params.append('customerId', String(selectedFolder.id));
      params.append('linkStatus', 'confirmed,manually_corrected');
    } else {
      params.append('linkStatus', activeView === 'pending' ? 'pending_assignment' : 'confirmed,manually_corrected');
    }
    if (selectedCustomerFilter) params.append('customer', selectedCustomerFilter);
    if (debouncedSearch.trim()) params.append('search', debouncedSearch.trim());

    if (withLimit) {
      params.append('limit', '18');
      params.append('page', String(targetPage));
    }
    return params;
  };

  // Load all customer folders (with automatic fallback to /api/customers)
  const fetchFolders = async (silent = false) => {
    if (!silent) setFoldersLoading(true);
    try {
      let folderList = [];
      let pendingUnlinked = 0;

      const res = await fetch('/api/customer-folders', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        folderList = Array.isArray(data.folders) ? data.folders : [];
        pendingUnlinked = Number(data.unlinkedCount || 0);
      } else if (res.status === 404) {
        const fallbackRes = await fetch('/api/customers', { cache: 'no-store' });
        if (fallbackRes.ok) {
          const raw = await fallbackRes.json();
          folderList = (Array.isArray(raw) ? raw : []).map(c => ({
            ...c,
            report_count: Number(c.visit_count || 0),
            pending_count: 0,
            latest_technician: ''
          }));
        }
      }

      setFolders(folderList);
      setUnlinkedCount(pendingUnlinked);
      if (selectedFolderRef.current) {
        const updated = folderList.find(f => f.id === selectedFolderRef.current.id);
        if (updated) setSelectedFolder(updated);
      }
    } catch (err) {
      console.error('Failed to load customer folders:', err);
    } finally {
      if (!silent) setFoldersLoading(false);
    }
  };

  // Fetch reports based on active filters (resets to page 1)
  const fetchReports = async () => {
    if (activeView === 'folders' && !selectedFolder) {
      setLoading(false);
      await fetchFolders(false);
      try {
        const statsRes = await fetch('/api/stats', { cache: 'no-store' });
        if (statsRes.ok) setStats(await statsRes.json());
      } catch {}
      return;
    }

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

  const silentRefresh = async () => {
    try {
      if (activeViewRef.current === 'folders') {
        fetchFolders(true);
        if (!selectedFolderRef.current) {
          const statsRes = await fetch('/api/stats', { cache: 'no-store' });
          if (statsRes.ok) setStats(await statsRes.json());
          return;
        }
      }
      const params = buildQueryParams(1, true);
      const res = await fetch(`/api/reports?${params.toString()}`, { cache: 'no-store' });
      if (res.status === 401) return;
      const data = await res.json();

      if (data && Array.isArray(data.reports)) {
        if (pageRef.current <= 1) {
          setReports(data.reports);
          setTotalCount(data.total);
          setHasMore(data.hasMore);
        } else {
          setReports(prev => {
            const seen = new Set(prev.map(r => r.id));
            const brandNew = data.reports.filter(r => !seen.has(r.id));
            const updatedMap = new Map(data.reports.map(r => [r.id, r]));
            const mergedExisting = prev.map(r => updatedMap.get(r.id) || r);
            return brandNew.length > 0 ? [...brandNew, ...mergedExisting] : mergedExisting;
          });
          setTotalCount(data.total);
        }
      }

      const statsRes = await fetch('/api/stats', { cache: 'no-store' });
      if (statsRes.ok) {
        const statsData = await statsRes.json();
        setStats(statsData);
      }
    } catch (err) {
      console.debug('Silent refresh skipped:', err);
    }
  };

  fetchReportsRef.current = fetchReports;
  silentRefreshRef.current = silentRefresh;

  // Keep management dashboard updated in real time for ALL new reports + fallback auto-refresh.
  useEffect(() => {
    const events = new EventSource('/api/management/events', { withCredentials: true });
    const handleNewReport = event => {
      let report;
      try {
        report = JSON.parse(event.data);
      } catch {
        return;
      }
      if (report.customer_link_status === 'pending_assignment') {
        setNewPendingCount(count => count + 1);
        setLiveReportNotice(report);
        if (soundEnabled) {
          playNotificationChime();
        }
        if (activeViewRef.current === 'pending' || activeViewRef.current === 'folders') {
          silentRefreshRef.current?.();
        } else {
          fetch('/api/stats', { cache: 'no-store' })
            .then(r => (r.ok ? r.json() : null))
            .then(s => { if (s) setStats(s); })
            .catch(() => {});
        }
      } else {
        if (activeViewRef.current === 'main' || activeViewRef.current === 'folders') {
          silentRefreshRef.current?.();
        }
      }
    };
    const handleOpen = () => silentRefreshRef.current?.();
    events.addEventListener('new-report', handleNewReport);
    events.addEventListener('open', handleOpen);
    return () => {
      events.removeEventListener('new-report', handleNewReport);
      events.removeEventListener('open', handleOpen);
      events.close();
    };
  }, [soundEnabled]);

  useEffect(() => {
    const triggerRefresh = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        silentRefreshRef.current?.();
      }
    };
    const intervalId = window.setInterval(triggerRefresh, 15000);
    document.addEventListener('visibilitychange', triggerRefresh);
    window.addEventListener('focus', triggerRefresh);
    window.addEventListener('online', triggerRefresh);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', triggerRefresh);
      window.removeEventListener('focus', triggerRefresh);
      window.removeEventListener('online', triggerRefresh);
    };
  }, []);

  useEffect(() => () => {
    notificationAudioRef.current?.close().catch(() => {});
  }, []);


  const playNotificationChime = () => {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      if (!notificationAudioRef.current) notificationAudioRef.current = new AudioContextClass();
      const context = notificationAudioRef.current;
      context.resume().then(() => {
        const now = context.currentTime;
        // 3 crystal chime notes (G5, B5, E6) at high volume (0.85)
        const notes = [
          { freq: 784, time: 0, duration: 0.20, volume: 0.75 },
          { freq: 987, time: 0.12, duration: 0.22, volume: 0.80 },
          { freq: 1318, time: 0.24, duration: 0.40, volume: 0.88 }
        ];

        notes.forEach(({ freq, time, duration, volume }) => {
          const osc = context.createOscillator();
          const gain = context.createGain();
          const start = now + time;

          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, start);

          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.exponentialRampToValueAtTime(volume, start + 0.025);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

          osc.connect(gain);
          gain.connect(context.destination);

          osc.start(start);
          osc.stop(start + duration + 0.05);
        });
      }).catch(err => console.debug('Audio resume/play error:', err));
    } catch (e) {
      console.warn('Audio chime error:', e);
    }
  };

  useEffect(() => {
    if (!soundEnabled) return;
    const unlockAudio = () => {
      try {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) return;
        if (!notificationAudioRef.current) notificationAudioRef.current = new AudioContextClass();
        if (notificationAudioRef.current.state === 'suspended') {
          notificationAudioRef.current.resume().catch(() => {});
        }
      } catch {}
    };
    window.addEventListener('click', unlockAudio, { once: true });
    window.addEventListener('touchstart', unlockAudio, { once: true });
    window.addEventListener('keydown', unlockAudio, { once: true });
    return () => {
      window.removeEventListener('click', unlockAudio);
      window.removeEventListener('touchstart', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
  }, [soundEnabled]);

  const toggleNotificationSound = async () => {
    if (soundEnabled) {
      setSoundEnabled(false);
      try { localStorage.setItem('safety_zone_sound_enabled', 'false'); } catch {}
      return;
    }
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      if (!notificationAudioRef.current) notificationAudioRef.current = new AudioContextClass();
      await notificationAudioRef.current.resume();
      playNotificationChime();
      setSoundEnabled(true);
      try { localStorage.setItem('safety_zone_sound_enabled', 'true'); } catch {}
    } catch (error) {
      console.error('Could not enable notification sound:', error);
    }
  };

  useEffect(() => {
    if (!liveReportNotice) return undefined;
    const timer = window.setTimeout(() => setLiveReportNotice(null), 9000);
    return () => window.clearTimeout(timer);
  }, [liveReportNotice]);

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
    fetchFolders(true);
  }, []);

  useEffect(() => {
    fetchReports();
  }, [activeView, selectedFolder?.id, period, startDate, endDate, selectedTreatment, selectedRemarks, selectedTechnician, selectedCustomerFilter, debouncedSearch]);

  useEffect(() => {
    const handleSync = () => fetchReportsRef.current?.();
    window.addEventListener('safety-zone-report-synced', handleSync);
    return () => window.removeEventListener('safety-zone-report-synced', handleSync);
  }, []);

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
        const response = await fetch(`/api/customers?q=${encodeURIComponent(assignmentCustomerSearch.trim())}&nameOnly=true&limit=20`, {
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
        fetchFolders(true);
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
  };

  const normalizeCustomerName = value => String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();

  const saveAssignment = async event => {
    event.preventDefault();
    if (!reportForAssignment) return;
    setSavingAssignment(true);
    try {
      let targetCustomerId = assignmentCustomerId || null;
      if (assignmentMode === 'new') {
        const normalizedNewName = normalizeCustomerName(newCustomerName);
        const existingResponse = await fetch(`/api/customers?q=${encodeURIComponent(newCustomerName.trim())}&limit=20`, {
          cache: 'no-store'
        });
        const existingCustomers = await existingResponse.json();
        if (!existingResponse.ok) throw new Error(existingCustomers.error || 'Could not check customer name');
        const duplicateCustomer = existingCustomers.find(customer =>
          normalizeCustomerName(customer.customer_name) === normalizedNewName
        );
        if (duplicateCustomer) {
          alert('هذا الاسم مسجل بالفعل لعميل موجود. اختر "ربط بعميل موجود" بدلًا من إنشاء عميل جديد.');
          setAssignmentMode('existing');
          setAssignmentCustomerSearch(`${duplicateCustomer.customer_name} (${duplicateCustomer.customer_code})`);
          setAssignmentCustomerId(String(duplicateCustomer.id));
          return;
        }

        const customerResponse = await fetch('/api/customers', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: newCustomerName,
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
      fetchFolders(true);
    } catch (error) {
      alert('فشل تحديث ربط العميل: ' + error.message);
    } finally {
      setSavingAssignment(false);
    }
  };

  const isPendingAssignment = reportForAssignment?.customer_link_status === 'pending_assignment';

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

  // Export customer folder as a normal folder containing a PNG image of every report
  const exportCustomerFolderImages = async () => {
    if (!selectedFolder) return;
    let parentDirHandle = null;
    try {
      parentDirHandle = await pickCustomerExportDirectory();
    } catch (pickErr) {
      if (pickErr?.name === 'AbortError') return;
      console.warn('Directory picker unavailable, falling back to direct image downloads:', pickErr);
    }

    setIsExportingFolderImages(true);
    setFolderExportProgress(null);
    try {
      const params = buildQueryParams(1, false);
      const res = await fetch(`/api/reports?${params.toString()}`);
      const data = await res.json();
      const exportList = Array.isArray(data) ? data : (data.reports || []);

      if (exportList.length === 0) {
        alert('لا توجد تقارير في هذا المجلد للتصدير');
        return;
      }

      const result = await downloadCustomerFolderImages(
        selectedFolder.customer_name,
        exportList,
        parentDirHandle,
        (progress) => setFolderExportProgress(progress)
      );
      if (result?.mode === 'folder') {
        alert(`تم حفظ ${result.count} صورة تقرير داخل مجلد "${result.folderName}" بنجاح`);
      }
    } catch (err) {
      if (err?.name === 'AbortError') return;
      console.error('Failed to export folder images:', err);
      alert('فشل تحميل مجلد الصور: ' + (err.message || 'خطأ غير معروف'));
    } finally {
      setIsExportingFolderImages(false);
      setFolderExportProgress(null);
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
      const folderSlug = (activeView === 'folders' && selectedFolder) ? `_${selectedFolder.customer_name.replace(/[\\/:*?"<>|]/g, '_')}` : '';
      link.setAttribute('download', `تقارير_منطقة_الأمان${folderSlug}_${getJeddahDateString()}.csv`);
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

  // Filtered and sorted customer folders
  const filteredFolders = useMemo(() => {
    const q = folderSearch.trim().toLowerCase();
    const list = folders.filter(f => {
      if (!q) return true;
      return (
        (f.customer_name || '').toLowerCase().includes(q) ||
        (f.customer_code || '').toLowerCase().includes(q) ||
        (f.location || '').toLowerCase().includes(q) ||
        (f.phone || '').toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (folderSort === 'alpha') {
        return (a.customer_name || '').localeCompare(b.customer_name || '', 'ar');
      }
      if (folderSort === 'recent') {
        const dA = a.last_visit || '';
        const dB = b.last_visit || '';
        if (dB !== dA) return dB.localeCompare(dA);
        return (b.report_count || 0) - (a.report_count || 0);
      }
      // default: most_reports
      const diff = (b.report_count || 0) - (a.report_count || 0);
      if (diff !== 0) return diff;
      return (b.last_visit || '').localeCompare(a.last_visit || '');
    });
  }, [folders, folderSearch, folderSort]);

  // Unique customers from all reports for quick customer pills
  const topCustomers = useMemo(() => {
    if (!stats || !stats.customerVisits) return [];
    return Object.entries(stats.customerVisits)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);
  }, [stats]);

  return (
    <div className="dashboard-page space-y-6 pb-12">
      
      {/* Top Banner & Quick Controls */}
      <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-emerald-950 rounded-3xl p-6 text-white shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-white/10 rounded-full text-xs font-semibold text-emerald-300 mb-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>لوحة تحكم الإدارة العامة</span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
            {activeView === 'pending'
              ? 'تقارير بانتظار المراجعة'
              : activeView === 'folders'
                ? (selectedFolder ? `مجلد العميل: ${selectedFolder.customer_name}` : 'مجلدات العملاء')
                : 'سجل زيارات وتقارير مكافحة الحشرات'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 mt-1">
            متابعة فورية لزيارات الفنيين، فرز حسب التاريخ أو نوع المكافحة أو الحي، وتصدير التقارير
          </p>
        </div>

        <div className="flex items-center flex-wrap gap-2.5">
          <button
            type="button"
            onClick={toggleNotificationSound}
            aria-pressed={soundEnabled}
            title={soundEnabled ? 'إيقاف صوت الإشعارات' : 'تفعيل صوت الإشعارات'}
            className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition-all border border-white/15"
          >
            {soundEnabled ? <Volume2 className="w-4 h-4 text-emerald-300" /> : <VolumeX className="w-4 h-4 text-slate-300" />}
            <span>{soundEnabled ? 'الصوت مفعّل' : 'تفعيل الصوت'}</span>
          </button>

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

      <div className="bg-white rounded-2xl p-2 border border-slate-200 shadow-sm flex flex-wrap sm:flex-nowrap gap-2">
        <button
          type="button"
          onClick={() => {
            setActiveView('main');
            setSelectedFolder(null);
            setSearchQuery('');
          }}
          className={`flex-1 rounded-xl px-4 py-3 text-sm font-bold transition-colors ${
            activeView === 'main' ? 'bg-emerald-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          التقارير المعتمدة
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveView('folders');
            setSelectedFolder(null);
            setSearchQuery('');
            fetchFolders(false);
          }}
          className={`flex-1 rounded-xl px-4 py-3 text-sm font-bold transition-colors inline-flex items-center justify-center gap-2 ${
            activeView === 'folders' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <FolderOpen className="w-4 h-4 flex-shrink-0" />
          <span>مجلدات العملاء</span>
          {folders.length > 0 && (
            <span className={`inline-flex min-w-6 h-5 px-1.5 items-center justify-center rounded-full text-[11px] font-black ${activeView === 'folders' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'}`}>
              {folders.length}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveView('pending');
            setSelectedFolder(null);
            setSearchQuery('');
            setNewPendingCount(0);
          }}
          className={`flex-1 rounded-xl px-4 py-3 text-sm font-bold transition-colors ${
            activeView === 'pending' ? 'bg-amber-500 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'
          } ${newPendingCount > 0 ? 'animate-pulse shadow-[0_0_18px_rgba(244,63,94,0.45)]' : ''}`}
        >
          <span>تقارير بانتظار المراجعة</span>
          {newPendingCount > 0 && (
            <span className={`mr-2 inline-flex min-w-6 h-6 px-1.5 items-center justify-center rounded-full text-xs font-black ${activeView === 'pending' ? 'bg-white text-amber-600' : 'bg-rose-500 text-white'}`}>
              {newPendingCount > 99 ? '99+' : newPendingCount}
            </span>
          )}
        </button>
      </div>

      {liveReportNotice && (
        <div role="status" aria-live="polite" className="fixed top-20 left-4 z-50 w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-emerald-200 bg-white p-4 shadow-xl">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-black text-slate-900">تقرير جديد بانتظار المراجعة</p>
              <p className="mt-1 text-sm text-slate-600">#{liveReportNotice.report_number} · {liveReportNotice.customer_name}</p>
              <p className="text-xs text-slate-500">{liveReportNotice.location} · {liveReportNotice.technician_name}</p>
              <button type="button" className="mt-2 text-sm font-bold text-emerald-700 underline" onClick={() => { setActiveView('pending'); setNewPendingCount(0); setLiveReportNotice(null); }}>
                عرض التقارير المعلقة
              </button>
            </div>
            <button type="button" aria-label="إغلاق الإشعار" className="text-slate-400 hover:text-slate-700" onClick={() => setLiveReportNotice(null)}>×</button>
          </div>
        </div>
      )}

      {/* KPI Stats Cards (main & pending views only) */}
      {activeView !== 'folders' && (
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
      )}

      {/* Customer Folders Grid View */}
      {activeView === 'folders' && !selectedFolder && (
        <div className="space-y-5">
          {/* Folder Search & Sort Toolbar */}
          <div className="bg-white rounded-3xl p-4 sm:p-5 border border-slate-200 shadow-sm flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-3.5" />
              <input
                type="text"
                value={folderSearch}
                onChange={(e) => setFolderSearch(e.target.value)}
                placeholder="ابحث عن مجلد عميل (الاسم، الكود، الموقع)..."
                className="w-full pl-8 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
              {folderSearch && (
                <button
                  type="button"
                  onClick={() => setFolderSearch('')}
                  className="absolute left-3 top-3 text-xs text-slate-400 hover:text-slate-600"
                >
                  ✕
                </button>
              )}
            </div>

            <div className="flex items-center flex-wrap gap-2">
              <div className="flex items-center bg-slate-100 p-1 rounded-xl">
                {[
                  { id: 'most_reports', label: 'الأكثر تقارير' },
                  { id: 'recent', label: 'الأحدث زيارة' },
                  { id: 'alpha', label: 'أبجدياً' }
                ].map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFolderSort(opt.id)}
                    className={`text-xs font-bold px-3 py-2 rounded-lg transition-all ${
                      folderSort === opt.id
                        ? 'bg-white text-blue-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <span className="text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200 px-3 py-2 rounded-xl">
                {filteredFolders.length} مجلد
              </span>
            </div>
          </div>

          {/* Unlinked reports quick notice */}
          {unlinkedCount > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs sm:text-sm font-semibold text-amber-900">
                <AlertCircle className="w-4 h-4 text-amber-600 flex-shrink-0" />
                <span>يوجد <strong>{unlinkedCount}</strong> تقرير بانتظار المراجعة (لا يظهر داخل مجلدات العملاء حتى يتم اعتماده وربطه).</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveView('pending');
                  setNewPendingCount(0);
                }}
                className="text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white px-3.5 py-2 rounded-xl transition-colors"
              >
                عرض وربط التقارير المعلقة
              </button>
            </div>
          )}

          {/* Folders Grid */}
          {foldersLoading && folders.length === 0 ? (
            <div className="bg-white rounded-3xl p-12 text-center border border-slate-200 shadow-sm">
              <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
              <p className="text-sm text-slate-500 font-medium">جاري تحميل مجلدات العملاء...</p>
            </div>
          ) : filteredFolders.length === 0 ? (
            <div className="bg-white rounded-3xl p-12 text-center border border-slate-200 shadow-sm space-y-2">
              <Folder className="w-10 h-10 text-slate-300 mx-auto" />
              <h4 className="text-base font-bold text-slate-800">لا توجد مجلدات مطابقة</h4>
              <p className="text-xs text-slate-500">جرب تغيير نص البحث أو مسحه لعرض جميع العملاء.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {filteredFolders.map(folder => (
                <button
                  key={folder.id}
                  type="button"
                  onClick={() => {
                    setSelectedFolder(folder);
                    setSearchQuery('');
                    setPeriod('all');
                    setSelectedTreatment('all');
                    setSelectedRemarks('all');
                    setSelectedTechnician('all');
                  }}
                  className="group text-right flex flex-col focus:outline-none"
                >
                  {/* Folder Top Tab */}
                  <div className="flex items-center justify-between px-4">
                    <div className="h-2.5 w-24 rounded-t-xl bg-gradient-to-l from-amber-400 to-amber-300 border border-b-0 border-amber-300/80 group-hover:from-blue-500 group-hover:to-emerald-500 group-hover:border-blue-400 transition-colors" />
                  </div>

                  {/* Folder Body */}
                  <div className="w-full flex-1 bg-white rounded-3xl rounded-tr-xl border border-slate-200 p-5 shadow-xs group-hover:shadow-lg group-hover:border-blue-300 group-hover:-translate-y-0.5 transition-all flex flex-col justify-between">
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-3">
                        <div className="w-11 h-11 rounded-2xl bg-amber-50 border border-amber-200/80 text-amber-600 group-hover:bg-blue-50 group-hover:border-blue-200 group-hover:text-blue-600 flex items-center justify-center transition-colors flex-shrink-0">
                          <Folder className="w-5 h-5 group-hover:hidden" />
                          <FolderOpen className="w-5 h-5 hidden group-hover:block" />
                        </div>
                        <span className="font-mono text-[11px] font-bold text-slate-500 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-lg" dir="ltr">
                          {folder.customer_code}
                        </span>
                      </div>

                      <h3 className="text-base font-black text-slate-900 group-hover:text-blue-700 transition-colors line-clamp-2 leading-snug mb-2">
                        {folder.customer_name}
                      </h3>

                      <div className="space-y-1 text-xs text-slate-500 min-h-[2.25rem]">
                        {folder.location ? (
                          <p className="flex items-center gap-1.5 truncate">
                            <MapPin className="w-3.5 h-3.5 text-blue-500 flex-shrink-0" />
                            <span className="truncate">{folder.location}</span>
                          </p>
                        ) : (
                          <p className="text-slate-400 text-[11px]">الموقع غير مسجل</p>
                        )}
                        {folder.phone && (
                          <p className="flex items-center gap-1.5 font-mono text-[11px] text-slate-600" dir="ltr">
                            <Phone className="w-3 h-3 text-emerald-600 flex-shrink-0" />
                            <span>{folder.phone}</span>
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`inline-flex items-center gap-1 text-xs font-black px-2.5 py-1 rounded-xl border ${
                          folder.report_count > 0
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-slate-100 text-slate-500 border-slate-200'
                        }`}>
                          <FileText className="w-3.5 h-3.5" />
                          <span>{folder.report_count} تقرير</span>
                        </span>

                      </div>

                      <span className="text-[11px] font-semibold text-slate-400 font-mono" dir="ltr">
                        {folder.last_visit || '—'}
                      </span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Open Customer Folder Header & Breadcrumb */}
      {activeView === 'folders' && selectedFolder && (
        <div className="bg-white rounded-3xl p-5 border border-blue-200 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-bold">
              <button
                type="button"
                onClick={() => {
                  setSelectedFolder(null);
                  setSearchQuery('');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 transition-colors"
              >
                <ArrowRight className="w-4 h-4" />
                <span>العودة إلى جميع المجلدات</span>
              </button>
              <span className="text-slate-300">/</span>
              <span className="text-blue-700 truncate max-w-[14rem] sm:max-w-xs">{selectedFolder.customer_name}</span>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center bg-slate-100 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setFolderViewMode('list')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    folderViewMode === 'list' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                  <span>قائمة</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFolderViewMode('cards')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    folderViewMode === 'cards' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>بطاقات</span>
                </button>
              </div>

              <button
                type="button"
                onClick={exportCustomerFolderImages}
                disabled={isExportingFolderImages}
                title="تحميل مجلد يحتوي على صور جميع تقارير هذا العميل"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-bold transition-colors shadow-xs"
              >
                {isExportingFolderImages ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                <span>
                  {isExportingFolderImages
                    ? (folderExportProgress
                        ? `جاري تجهيز الصور (${folderExportProgress.current}/${folderExportProgress.total})...`
                        : 'جاري التجهيز...')
                    : 'تصدير مجلد العميل'}
                </span>
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-3 border-t border-slate-100">
            <div className="flex items-center gap-3.5">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-blue-600 to-emerald-600 text-white flex items-center justify-center shadow-md flex-shrink-0">
                <FolderOpen className="w-7 h-7" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-xl font-black text-slate-900">{selectedFolder.customer_name}</h2>
                  <span className="font-mono text-xs font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-lg" dir="ltr">
                    {selectedFolder.customer_code}
                  </span>
                </div>
                <div className="flex items-center flex-wrap gap-3 text-xs text-slate-500 mt-1">
                  {selectedFolder.location && (
                    <span className="flex items-center gap-1 font-medium">
                      <MapPin className="w-3.5 h-3.5 text-blue-500" />
                      {selectedFolder.location}
                    </span>
                  )}
                  {selectedFolder.phone && (
                    <span className="flex items-center gap-1 font-mono" dir="ltr">
                      <Phone className="w-3.5 h-3.5 text-emerald-600" />
                      {selectedFolder.phone}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl px-4 py-2 text-center">
                <p className="text-[10px] font-bold text-emerald-700">إجمالي التقارير</p>
                <p className="text-lg font-black text-emerald-800 font-mono">{totalCount || selectedFolder.report_count || 0}</p>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-2xl px-4 py-2 text-center">
                <p className="text-[10px] font-bold text-slate-500">آخر زيارة</p>
                <p className="text-sm font-black text-slate-800 font-mono mt-0.5" dir="ltr">{selectedFolder.last_visit || '—'}</p>
              </div>
            </div>
          </div>

          {/* Dedicated Folder-Only Filter Bar (Period + Treatment + Technician, no customer search) */}
          <div className="bg-slate-50/90 border border-blue-100 rounded-2xl p-3 space-y-2.5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
              {/* Period Pills */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] font-bold text-slate-500 ml-1 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-blue-600" />
                  <span>الفترة:</span>
                </span>
                {[
                  { id: 'all', label: 'الكل' },
                  { id: 'today', label: 'اليوم' },
                  { id: 'week', label: 'الأسبوع' },
                  { id: 'month', label: 'الشهر' },
                  { id: 'custom', label: 'مخصص' },
                ].map(tab => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setPeriod(tab.id)}
                    className={`text-xs font-bold px-3 py-1.5 rounded-xl transition-all ${
                      period === tab.id
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'bg-white text-slate-600 border border-slate-200 hover:border-blue-300'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Treatment & Technician inline selects */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-2.5 py-1">
                  <Bug className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                  <select
                    value={selectedTreatment}
                    onChange={(e) => setSelectedTreatment(e.target.value)}
                    aria-label="نوع المكافحة"
                    className="text-xs font-semibold bg-transparent border-none focus:ring-0 py-1 pr-1 pl-4 text-slate-700"
                  >
                    <option value="all">كل أنواع المكافحة</option>
                    {TREATMENTS.map(t => (
                      <option key={t.id} value={t.id}>{t.ar}</option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-2.5 py-1">
                  <User className="w-3.5 h-3.5 text-purple-600 flex-shrink-0" />
                  <select
                    value={selectedTechnician}
                    onChange={(e) => setSelectedTechnician(e.target.value)}
                    aria-label="الفني"
                    className="text-xs font-semibold bg-transparent border-none focus:ring-0 py-1 pr-1 pl-4 text-slate-700"
                  >
                    <option value="all">كل الفنيين</option>
                    {TECHNICIANS.map(t => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>

                {(period !== 'all' || selectedTreatment !== 'all' || selectedTechnician !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setPeriod('all');
                      setSelectedTreatment('all');
                      setSelectedTechnician('all');
                    }}
                    className="text-xs font-bold text-rose-600 hover:text-rose-700 bg-rose-50 border border-rose-200 px-3 py-1.5 rounded-xl"
                  >
                    مسح
                  </button>
                )}
              </div>
            </div>

            {period === 'custom' && (
              <div className="pt-2 border-t border-blue-100 flex flex-wrap items-center gap-3 text-xs font-semibold text-slate-600">
                <span>من:</span>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-mono"
                />
                <span>إلى:</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-mono"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Customer Quick History Drilldown Pills (main view only) */}
      {activeView !== 'folders' && topCustomers.length > 0 && (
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

      {(activeView !== 'folders' || selectedFolder) && (<>
      {/* Comprehensive Filtering & Categorization Toolbar (main & pending views only) */}
      {activeView !== 'folders' && (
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
      )}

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
      ) : activeView === 'folders' && selectedFolder && folderViewMode === 'list' ? (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                <tr>
                  <th className="py-3.5 px-4">رقم التقرير</th>
                  <th className="py-3.5 px-4">التاريخ والوقت</th>
                  <th className="py-3.5 px-4">الموقع</th>
                  <th className="py-3.5 px-4">نوع المكافحة</th>
                  <th className="py-3.5 px-4">الفني</th>
                  <th className="py-3.5 px-4">الحالة</th>
                  <th className="py-3.5 px-4 text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reports.map((report) => (
                  <tr key={report.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 font-mono font-black text-red-600" dir="ltr">#{report.report_number}</td>
                    <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap" dir="ltr">
                      {formatJeddahDateTimeNoSeconds(report.technician_created_at || report.created_at)}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-700">{report.location}</td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap gap-1 max-w-xs">
                        {(report.treatments || []).map((tId) => {
                          const tObj = TREATMENTS.find(x => x.id === tId);
                          return (
                            <span key={tId} className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-100">
                              {tObj ? tObj.ar : tId}
                            </span>
                          );
                        })}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-bold text-slate-800">{report.technician_name}</td>
                    <td className="py-3 px-4">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                        report.customer_link_status === 'pending_assignment'
                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : report.customer_link_status === 'manually_corrected'
                            ? 'bg-blue-50 text-blue-700 border-blue-200'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      }`}>
                        {report.customer_link_status === 'pending_assignment' ? 'بانتظار المراجعة' : report.customer_link_status === 'manually_corrected' ? 'تم تصحيحه' : 'مرتبط'}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-center gap-1.5">
                        <button onClick={() => onSelectReport(report)} title="معاينة السند" className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white"><Eye className="w-3.5 h-3.5" /></button>
                        <button onClick={() => handleShareReport(report)} disabled={sharingReport?.id === report.id} title="مشاركة" className="p-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-60">
                          {sharingReport?.id === report.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Share2 className="w-3.5 h-3.5" />}
                        </button>
                        <button onClick={() => handleDownloadReport(report)} disabled={downloadingReport?.id === report.id} title="تحميل PNG" className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 disabled:opacity-60">
                          {downloadingReport?.id === report.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                        </button>
                        <button onClick={() => openAssignment(report)} title="تعديل العميل" className="p-2 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200"><Pencil className="w-3.5 h-3.5" /></button>
                        <button onClick={() => setReportPendingDelete(report)} title="حذف" className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"><Trash2 className="w-3.5 h-3.5" /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
                      ? 'بانتظار المراجعة'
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
                  onClick={() => openAssignment(report)}
                  aria-label={activeView === 'pending' ? 'ربط العميل' : 'تعديل اسم العميل'}
                  title={activeView === 'pending' ? 'ربط العميل' : 'تعديل اسم العميل'}
                  className={`h-10 w-full text-xs font-bold rounded-xl transition-colors border flex items-center justify-center ${
                    activeView === 'pending'
                      ? 'bg-amber-500 hover:bg-amber-600 text-white border-amber-500'
                      : 'bg-white hover:bg-blue-50 text-blue-700 border-blue-200'
                  }`}
                >
                  {activeView === 'pending' ? (
                    <UserPlus className="w-3.5 h-3.5" />
                  ) : (
                    <Pencil className="w-3.5 h-3.5" />
                  )}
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

      </>)}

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
        <div className="customer-edit-modal fixed inset-0 z-[70] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4" dir="rtl">
          <form onSubmit={saveAssignment} className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 p-6">
            <div className="flex items-start justify-between gap-4 mb-5">
              <div>
                <p className="text-xs font-bold text-emerald-700 mb-1">
                  {isPendingAssignment ? 'تحديد العميل' : 'تعديل بيانات التقرير'}
                </p>
                <h2 className="text-lg font-black text-slate-900">
                  {isPendingAssignment ? 'ربط التقرير بالعميل' : 'تعديل اسم العميل'}
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  {isPendingAssignment
                    ? 'اختر العميل المرتبط بهذا التقرير.'
                    : 'غيّر العميل المرتبط بهذا التقرير.'}
                </p>
              </div>
              <button type="button" onClick={() => setReportForAssignment(null)} className="text-slate-400 hover:text-slate-700 text-xl">×</button>
            </div>
            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3 mb-4">
              <p className="text-[11px] text-slate-500 mb-1">
                {isPendingAssignment ? 'الاسم الذي أدخله الفني' : 'الاسم الحالي'}
              </p>
              <p className="font-bold text-slate-900">{reportForAssignment.customer_name || 'غير محدد'}</p>
            </div>
            <label className="block text-sm font-bold mb-1.5">
              {isPendingAssignment ? 'اختر طريقة الربط' : 'اختر الإجراء'}
            </label>
            <div className="grid grid-cols-2 gap-2 mb-3">
              <button type="button" onClick={() => setAssignmentMode('existing')} className={`py-2 rounded-xl text-xs font-bold ${assignmentMode === 'existing' ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
                {isPendingAssignment ? 'اختيار عميل موجود' : 'ربط بعميل موجود'}
              </button>
              <button type="button" onClick={() => setAssignmentMode('new')} className={`py-2 rounded-xl text-xs font-bold ${assignmentMode === 'new' ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
                إنشاء عميل جديد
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
                  placeholder="اكتب اسم العميل"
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
                <input value={newCustomerName} onChange={event => setNewCustomerName(event.target.value)} placeholder="اكتب اسم العميل" required className="w-full h-11 rounded-xl border-2 border-slate-300 bg-slate-50 px-3 text-sm" />
              </div>
            )}
            <div className="grid grid-cols-2 gap-3 mt-5">
              <button type="button" onClick={() => setReportForAssignment(null)} className="py-3 rounded-xl bg-slate-100 text-slate-700 font-bold">إلغاء</button>
              <button type="submit" disabled={savingAssignment} className="py-3 rounded-xl bg-emerald-600 text-white font-bold disabled:opacity-60">
                {savingAssignment ? 'جارٍ الحفظ...' : 'حفظ التعديل'}
              </button>
            </div>
          </form>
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
