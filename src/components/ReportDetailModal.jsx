import React, { useState } from 'react';
import { X, Printer, Download, Loader2, Share2 } from 'lucide-react';
import PictureReportOverlay from './PictureReportOverlay';
import { shareReportVoucherImage, downloadReportVoucherPNG } from '../utils/reportCanvasGenerator';
import { formatJeddahDateTime } from '../utils/localDate';

export default function ReportDetailModal({ report, onClose }) {
  const [isDownloading, setIsDownloading] = useState(false);
  const [isSharing, setIsSharing] = useState(false);

  if (!report) return null;

  const handlePrint = () => {
    window.print();
  };

  const handleShareImage = async () => {
    setIsSharing(true);
    try {
      await shareReportVoucherImage(report);
    } catch (err) {
      console.error('Failed to share voucher image:', err);
      alert('Failed to share voucher image: ' + (err.message || 'Unknown error'));
    } finally {
      setIsSharing(false);
    }
  };

  const handleDownloadImage = async () => {
    setIsDownloading(true);
    try {
      await downloadReportVoucherPNG(report);
    } catch (err) {
      console.error('Failed to download voucher image:', err);
      alert('Failed to download voucher image: ' + (err.message || 'Unknown error'));
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div id="official-report-modal" className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 print:p-0 print:bg-white print:static print:overflow-visible">
      <div id="official-report-modal-wrapper" className="relative w-full max-w-2xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[95vh] print:max-h-none print:shadow-none print:border-none print:rounded-none print:w-full">
        
        {/* Modal Top Bar - Hidden on print */}
        <div className="relative flex flex-col gap-3 px-3 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5 bg-slate-900 text-white border-b border-slate-800 print:hidden no-print">
          <div className="flex min-w-0 flex-wrap items-center gap-2 pr-12 sm:pr-0">
            <span className="font-mono text-xs bg-emerald-500/20 text-emerald-300 px-2.5 py-1 rounded-full font-bold">
              #{report.report_number}
            </span>
            <span className="text-xs sm:text-sm font-medium text-slate-300">
              Official Service Report Voucher
            </span>
            <span className="text-[10px] sm:text-xs font-mono text-slate-400" dir="ltr">
              {formatJeddahDateTime(report.technician_created_at || report.created_at)}
            </span>
          </div>

          <div className="grid w-full grid-cols-3 items-center gap-1.5 sm:flex sm:w-auto sm:gap-2">
            <button
              onClick={handleShareImage}
              disabled={isSharing || isDownloading}
              className="inline-flex min-w-0 items-center justify-center gap-1 px-2 py-2 text-[10px] font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white rounded-xl shadow-sm transition-colors sm:gap-1.5 sm:px-3 sm:py-1.5 sm:text-xs"
              title="Share voucher image via WhatsApp or other apps"
            >
              {isSharing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Share2 className="w-3.5 h-3.5" />
              )}
              <span className="truncate sm:inline">
                {isSharing ? 'Preparing...' : 'Share Image'}
              </span>
            </button>

            <button
              onClick={handleDownloadImage}
              disabled={isSharing || isDownloading}
              className="inline-flex min-w-0 items-center justify-center gap-1 px-2 py-2 text-[10px] font-semibold bg-slate-800 hover:bg-slate-700 border border-slate-700 disabled:opacity-60 text-slate-200 rounded-xl shadow-sm transition-colors sm:gap-1.5 sm:px-3 sm:py-1.5 sm:text-xs"
              title="Download voucher as PNG file"
            >
              {isDownloading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span className="truncate sm:inline">
                {isDownloading ? 'Downloading...' : 'Download PNG'}
              </span>
            </button>

            <button
              onClick={handlePrint}
              className="inline-flex min-w-0 items-center justify-center gap-1 px-2 py-2 text-[10px] font-semibold bg-blue-700 hover:bg-blue-600 text-white rounded-xl shadow-sm transition-colors sm:gap-1.5 sm:px-3 sm:py-1.5 sm:text-xs"
              title="Print report or save as PDF"
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="truncate sm:inline">Print / PDF</span>
            </button>
            <button
              onClick={onClose}
              className="absolute right-2 top-2 inline-flex h-11 w-11 items-center justify-center text-slate-200 hover:text-white rounded-xl hover:bg-slate-800 transition-colors sm:static sm:h-auto sm:w-auto sm:p-1.5"
              aria-label="Close report preview"
              title="Close report preview"
            >
              <X className="h-7 w-7 sm:h-5 sm:w-5" />
            </button>
          </div>
        </div>

        {/* Voucher Content - Overlaid directly on Picture.png */}
        <div id="official-report-voucher-container" className="overflow-y-auto p-3 sm:p-5 font-sans bg-slate-100 text-slate-800 print:overflow-visible print:p-0 print:m-0 print:bg-white print:w-full">
          <PictureReportOverlay
            reportNumber={report.report_number}
            date={report.date}
            customerName={report.customer_name}
            location={report.location}
            selectedTreatments={report.treatments}
            treatmentOther={report.treatment_other}
            resultsRemarks={report.results_remarks}
            customerRemarks={report.customer_remarks}
            technicianName={report.technician_name}
            technicianSignature={report.technician_signature}
            customerNameSign={report.customer_name_sign}
            customerSignature={report.customer_signature}
            className="print:shadow-none print:border-none"
          />
        </div>

      </div>
    </div>
  );
}
