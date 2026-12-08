import React from 'react';
import templateImage from '/service-report-template.png';

export default function PictureReportOverlay({
  reportNumber = '',
  date = '',
  customerName = '',
  location = '',
  selectedTreatments = [],
  treatmentOther = '',
  resultsRemarks = '',
  customerRemarks = '',
  technicianName = '',
  technicianSignature = '',
  customerNameSign = '',
  customerSignature = '',
  className = '',
  id = 'official-report-voucher'
}) {
  const isChecked = (id) => Array.isArray(selectedTreatments) && selectedTreatments.includes(id);

  // Exact percentage positions calibrated to Picture.png (762 x 1123)
  const treatmentPositions = {
    insect_spray: { left: '24.8%', top: '38.2%' },
    powder: { left: '24.7%', top: '40.7%' },
    gel: { left: '24.8%', top: '43.4%' },
    rat_control: { left: '24.7%', top: '46.2%' },
    fogging: { left: '67.2%', top: '38.2%' },
    termite_control: { left: '67.2%', top: '40.7%' },
    bed_bug_control: { left: '67.2%', top: '43.4%' },
    ant_control: { left: '67.2%', top: '46.1%' }
  };

  return (
    <div id={id} className={`relative w-full mx-auto select-none rounded-xl overflow-hidden border border-slate-300 shadow-lg bg-white ${className}`}>
      
      {/* 1. Base Official Template Image (Picture.png) */}
      <img
        src={templateImage}
        crossOrigin="anonymous"
        alt="Safety Zone Official Service Report"
        className="w-full h-auto block"
        draggable={false}
      />

      {/* 2. Overlaid Dynamic Content (Calibrated with percentage coordinates) */}
      
      {/* Red Stamped Report Number - Shifted down to center in the serial box */}
      <div
        className="report-print-serial absolute font-mono font-black text-red-600 tracking-wider text-[11px] sm:text-base md:text-lg transform -translate-y-1/2 drop-shadow-xs"
        style={{ left: '16.0%', top: '18.2%' }}
      >
        {reportNumber || ''}
      </div>

      {/* Date - Shifted down to sit directly on the line */}
      <div
        className="report-print-field absolute font-sans font-bold text-blue-950 text-[11px] sm:text-sm md:text-base transform -translate-y-1/2"
        style={{ left: '62.0%', top: '21.5%' }}
      >
        {date || '—'}
      </div>

      {/* Customer Name - Shifted down a little bit to sit on the line */}
      <div
        className="report-print-field absolute font-sans font-bold text-blue-950 text-[11px] sm:text-sm md:text-base transform -translate-y-1/2 truncate max-w-[50%]"
        style={{ left: '28.0%', top: '26.0%' }}
        title={customerName}
      >
        {customerName || <span className="text-slate-300 italic">Pending...</span>}
      </div>

      {/* Location - Shifted down a little bit to sit on the line */}
      <div
        className="report-print-field absolute font-sans font-bold text-blue-950 text-[11px] sm:text-sm md:text-base transform -translate-y-1/2 truncate max-w-[58%]"
        style={{ left: '21.6%', top: '30.4%' }}
        title={location}
      >
        {location || <span className="text-slate-300 italic">Pending...</span>}
      </div>

      {/* Treatment Checked Circles */}
      {Object.entries(treatmentPositions).map(([id, pos]) => {
        if (!isChecked(id)) return null;
        return (
          <div
            key={id}
            className="absolute transform -translate-x-1/2 -translate-y-1/2 flex items-center justify-center pointer-events-none"
            style={{ left: pos.left, top: pos.top }}
          >
            {/* Green filled circle checkmark inside the printed circle */}
            <div className="w-3.5 h-3.5 sm:w-4 sm:h-4 md:w-5 md:h-5 rounded-full bg-emerald-600 flex items-center justify-center text-white shadow-xs">
              <svg className="w-2.5 h-2.5 sm:w-3 sm:h-3 md:w-3.5 md:h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12"></polyline>
              </svg>
            </div>
          </div>
        );
      })}

      {/* Other Treatment Custom Text */}
      {isChecked('other') && (
        <div
          className="report-print-treatment absolute font-sans font-bold text-blue-950 text-[10px] sm:text-xs md:text-sm transform -translate-y-1/2 truncate max-w-[65%]"
          style={{ left: '20.0%', top: '48.9%' }}
        >
          {treatmentOther || 'Selected'}
        </div>
      )}

      {/* Results & Remarks */}
      <div
        className="report-print-remarks absolute font-sans font-semibold text-blue-950 text-[10px] sm:text-xs md:text-sm leading-relaxed overflow-hidden select-none pointer-events-none"
        style={{
          left: '9.5%',
          top: '56.5%',
          width: '81.0%',
          height: '8.2%',
        }}
      >
        <p className="line-clamp-3 whitespace-pre-wrap">{resultsRemarks || ''}</p>
      </div>

      {/* Customer Remarks */}
      <div
        className="report-print-remarks absolute font-sans font-semibold text-blue-950 text-[10px] sm:text-xs md:text-sm leading-relaxed overflow-hidden select-none pointer-events-none"
        style={{
          left: '9.5%',
          top: '67.5%',
          width: '81.0%',
          height: '8.2%',
        }}
      >
        <p className="line-clamp-3 whitespace-pre-wrap">{customerRemarks || ''}</p>
      </div>

      {/* Technician Name - Lowered to sit on the dotted line */}
      <div
        className="report-print-field absolute font-sans font-bold text-blue-950 text-[10px] sm:text-xs md:text-sm transform -translate-y-1/2 uppercase tracking-wide truncate max-w-[22%]"
        style={{ left: '29.5%', top: '79.9%' }}
      >
        {technicianName || '—'}
      </div>

      {/* Technician Signature */}
      <div
        className="absolute flex items-center justify-center overflow-hidden"
        style={{
          left: '56.5%',
          top: '76.8%',
          width: '34.0%',
          height: '5.6%',
        }}
      >
        {technicianSignature ? (
          <img
            src={technicianSignature}
            alt="Technician Signature"
            className="max-h-full max-w-full object-contain filter contrast-125"
          />
        ) : (
          <span className="inline-flex items-center text-[9px] sm:text-[10px] font-bold text-amber-700 bg-amber-50/90 border border-amber-200 rounded-full px-2.5 py-0.5 shadow-2xs">
            Pending Signature
          </span>
        )}
      </div>

      {/* Customer Name (Sign-off) - Aligned same as Technician Name */}
      {customerNameSign && customerNameSign.startsWith('data:image') ? (
        <div
          className="absolute flex items-center justify-center overflow-hidden"
          style={{
            left: '28.5%',
            top: '82.8%',
            width: '24.0%',
            height: '6.6%',
          }}
        >
          <img
            src={customerNameSign}
            alt="Customer Handwritten Name"
            className="max-h-full max-w-full object-contain filter contrast-125"
          />
        </div>
      ) : (
        <div
          className="report-print-field absolute font-sans font-bold text-blue-950 text-[10px] sm:text-xs md:text-sm transform -translate-y-1/2 uppercase tracking-wide truncate max-w-[22%]"
          style={{ left: '29.5%', top: '85.4%' }}
          title={(customerNameSign && customerNameSign.trim()) || customerName}
        >
          {(customerNameSign && customerNameSign.trim()) || customerName || (
            <span className="text-slate-300 italic text-[9px] sm:text-[10px]">Pending Name</span>
          )}
        </div>
      )}

      {/* Customer Signature (Drawn directly on the template) - Shifted down to match name */}
      <div
        className="absolute flex items-end justify-center"
        style={{
          left: '58.0%',
          top: '82.8%',
          width: '35.0%',
          height: '6.6%',
        }}
      >
        {customerSignature ? (
          <img
            src={customerSignature}
            alt="Customer Signature"
            className="max-h-full max-w-full object-contain filter contrast-125"
          />
        ) : (
          <span className="inline-flex items-center text-[9px] sm:text-[10px] font-bold text-amber-700 bg-amber-50/90 border border-amber-200 rounded-full px-2.5 py-0.5 shadow-2xs mb-0.5">
            Pending Signature
          </span>
        )}
      </div>

    </div>
  );
}
