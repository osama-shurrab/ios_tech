import React from 'react';
import { CheckCircle2, Circle } from 'lucide-react';
import { TREATMENTS } from '../constants/treatments';

export default function LiveServiceReportSheet({
  reportNumber,
  date,
  customerName,
  location,
  selectedTreatments = [],
  treatmentOther = '',
  resultsRemarks = '',
  customerRemarks = '',
  technicianName = '',
  technicianSignature = '',
  customerNameSign = '',
  customerSignature = ''
}) {
  const isChecked = (id) => selectedTreatments.includes(id);

  return (
    <div className="bg-white rounded-2xl border-4 border-double border-emerald-700 p-4 sm:p-6 shadow-md font-sans text-slate-800 max-w-full overflow-hidden select-none">
      
      {/* 1. Header Section */}
      <div className="flex items-center justify-between border-b-2 border-emerald-600 pb-3 mb-3 gap-2">
        {/* Left: English Branding */}
        <div className="text-left w-1/3">
          <h2 className="text-base sm:text-xl font-black text-brand-blue font-serif tracking-tight leading-tight">
            Safety Zone
          </h2>
          <p className="text-xs sm:text-sm font-bold text-slate-700">Pest control</p>
          <p className="text-[10px] sm:text-xs text-slate-500 font-medium">Mobile: 050 664 2146</p>
        </div>

        {/* Center: SafetyZone Logo */}
        <div className="flex flex-col items-center justify-center w-1/3">
          <div className="border-2 border-emerald-600 rounded-full px-2.5 py-0.5 sm:px-4 sm:py-1 flex items-center justify-center gap-1 bg-white shadow-xs">
            <span className="text-xs sm:text-sm font-black text-blue-900 tracking-tight">Safety</span>
            <div className="w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full bg-emerald-500 flex items-center justify-center text-[8px] text-white font-bold">
              🌍
            </div>
            <span className="text-xs sm:text-sm font-black text-emerald-600 tracking-tight">Zone</span>
          </div>
        </div>

        {/* Right: Arabic Branding */}
        <div className="text-right w-1/3" dir="rtl">
          <h2 className="text-base sm:text-xl font-black text-brand-green font-cairo tracking-tight leading-tight">
            منطقة الأمان
          </h2>
          <p className="text-xs sm:text-sm font-bold text-blue-800">مكافحة الحشرات</p>
          <p className="text-[10px] sm:text-xs text-slate-500 font-medium" dir="ltr">جوال: ٠٥٠٦٦٤٢١٤٦</p>
        </div>
      </div>

      {/* 2. Service Report Title & Serial Number */}
      <div className="flex items-center justify-between border-b border-emerald-500 pb-2 mb-3">
        <span className="text-sm sm:text-base font-black text-red-600 font-mono tracking-wider px-2 py-0.5 bg-red-50 border border-red-200 rounded">
          № {reportNumber || ''}
        </span>

        <h3 className="text-sm sm:text-lg font-bold text-blue-950 flex items-center gap-1.5">
          <span>Service Report</span>
          <span className="text-emerald-700 text-xs sm:text-sm">تقرير خدمة</span>
        </h3>

        <div className="text-xs sm:text-sm font-semibold text-slate-700 flex items-center gap-1">
          <span className="text-slate-500 text-[11px]">Date:</span>
          <span className="font-sans font-bold text-blue-950 border-b border-dotted border-blue-950/40 px-1">
            {date || '—'}
          </span>
        </div>
      </div>

      {/* 3. Customer Info */}
      <div className="space-y-2 mb-3 text-xs sm:text-sm">
        <div className="flex items-center justify-between border-b border-dotted border-slate-300 pb-1">
          <span className="font-bold text-slate-600">Customer Name:</span>
          <span className="font-black text-blue-950 text-sm sm:text-base px-2 truncate">
            {customerName || <span className="text-slate-300 italic">Pending input...</span>}
          </span>
          <span className="font-bold text-slate-500 text-[11px]" dir="rtl">اسم العميل</span>
        </div>

        <div className="flex items-center justify-between border-b border-dotted border-slate-300 pb-1">
          <span className="font-bold text-slate-600">Location:</span>
          <span className="font-bold text-blue-950 px-2 truncate">
            {location || <span className="text-slate-300 italic">Pending input...</span>}
          </span>
          <span className="font-bold text-slate-500 text-[11px]" dir="rtl">العنوان</span>
        </div>
      </div>

      {/* 4. Type of Treatment Section (Matching Picture.png exact 2-column layout) */}
      <div className="mb-3 bg-slate-50/60 border border-emerald-200 rounded-xl p-2.5 sm:p-3">
        <div className="text-center font-bold text-blue-900 text-[11px] sm:text-xs tracking-wider uppercase mb-2 border-b border-emerald-100 pb-1">
          TYPE OF TREATMENT
        </div>

        <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px] sm:text-xs">
          {/* Column 1 */}
          <div className="space-y-1.5">
            {[
              { id: 'insect_spray', en: 'Insect spray', ar: 'رش حشرات' },
              { id: 'powder', en: 'Powder', ar: 'بودرة' },
              { id: 'gel', en: 'Gel', ar: 'جل' },
              { id: 'rat_control', en: 'Rat Control', ar: 'مكافحة الفئران' }
            ].map(item => {
              const checked = isChecked(item.id);
              return (
                <div key={item.id} className="flex items-center justify-between px-1.5 py-0.5 rounded">
                  <span className={`font-medium ${checked ? 'text-emerald-900 font-bold' : 'text-slate-600'}`}>
                    {item.en}
                  </span>
                  <div className="mx-1">
                    {checked ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 fill-emerald-100" />
                    ) : (
                      <Circle className="w-4 h-4 text-slate-300" />
                    )}
                  </div>
                  <span className="text-slate-500 text-[10px]" dir="rtl">{item.ar}</span>
                </div>
              );
            })}
          </div>

          {/* Column 2 */}
          <div className="space-y-1.5">
            {[
              { id: 'fogging', en: 'Fogging', ar: 'تضبيب' },
              { id: 'termite_control', en: 'Termite Control', ar: 'مكافحة النمل الأبيض' },
              { id: 'bed_bug_control', en: 'Bed Bug Control', ar: 'مكافحة بق الفراش' },
              { id: 'ant_control', en: 'Ant Control', ar: 'مكافحة النمل' }
            ].map(item => {
              const checked = isChecked(item.id);
              return (
                <div key={item.id} className="flex items-center justify-between px-1.5 py-0.5 rounded">
                  <span className={`font-medium ${checked ? 'text-emerald-900 font-bold' : 'text-slate-600'}`}>
                    {item.en}
                  </span>
                  <div className="mx-1">
                    {checked ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 fill-emerald-100" />
                    ) : (
                      <Circle className="w-4 h-4 text-slate-300" />
                    )}
                  </div>
                  <span className="text-slate-500 text-[10px]" dir="rtl">{item.ar}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Other Treatment row */}
        <div className="mt-1.5 pt-1 border-t border-slate-200 flex items-center justify-between text-[11px] sm:text-xs">
          <span className="font-medium text-slate-700">Other:</span>
          <span className="flex-1 mx-2 border-b border-dotted border-slate-400 text-center font-semibold text-slate-800 truncate">
            {isChecked('other') ? (treatmentOther || 'Selected') : '—'}
          </span>
          <span className="text-slate-500 text-[10px]" dir="rtl">أخرى</span>
        </div>
      </div>

      {/* 5. Results & Remarks */}
      <div className="mb-2.5">
        <div className="flex items-center justify-between text-[11px] sm:text-xs font-bold text-blue-900 border-b border-slate-200 pb-0.5 mb-1">
          <span>Results & Remarks</span>
          <span className="text-[10px] text-slate-500" dir="rtl">نتائج وملاحظات</span>
        </div>
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-2 min-h-[38px] text-[11px] sm:text-xs font-mono text-slate-800 leading-snug">
          {resultsRemarks || <span className="text-slate-400 italic">No remarks entered.</span>}
        </div>
      </div>

      {/* 6. Customer Remarks */}
      <div className="mb-3">
        <div className="flex items-center justify-between text-[11px] sm:text-xs font-bold text-blue-900 border-b border-slate-200 pb-0.5 mb-1">
          <span>Customer Remarks</span>
          <span className="text-[10px] text-slate-500" dir="rtl">ملاحظات العميل</span>
        </div>
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-2 min-h-[32px] text-[11px] sm:text-xs font-mono text-slate-800 leading-snug">
          {customerRemarks || <span className="text-slate-400 italic">None.</span>}
        </div>
      </div>

      {/* 7. Sign-off Boxes (Technician & Customer) */}
      <div className="grid grid-cols-2 gap-3 pt-2 border-t-2 border-emerald-600">
        
        {/* Technician Box */}
        <div className="border border-slate-200 rounded-xl p-2 bg-slate-50/50">
          <div className="flex items-center justify-between text-[10px] sm:text-xs font-bold text-slate-700 mb-1">
            <span>Tech:</span>
            <span className="text-blue-950 font-extrabold uppercase">{technicianName || '—'}</span>
          </div>
          <div className="h-12 border-t border-dotted border-slate-300 flex items-center justify-center">
            {technicianSignature ? (
              <img src={technicianSignature} alt="Tech Sig" className="max-h-10 max-w-full object-contain" />
            ) : (
              <span className="inline-flex items-center text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-2.5 py-0.5">
                Pending Signature
              </span>
            )}
          </div>
        </div>

        {/* Customer Box */}
        <div className="border border-slate-200 rounded-xl p-2 bg-slate-50/50">
          <div className="flex items-center justify-between text-[10px] sm:text-xs font-bold text-slate-700 mb-1">
            <span>Customer Name:</span>
            {customerNameSign && customerNameSign.startsWith('data:image') ? (
              <img src={customerNameSign} alt="Customer Name" className="max-h-6 max-w-[120px] object-contain inline-block" />
            ) : (
              <span className="font-bold text-slate-900 truncate max-w-[160px]">
                {customerName || customerNameSign || (
                  <span className="inline-flex items-center text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-2.5 py-0.5">
                    Pending Name
                  </span>
                )}
              </span>
            )}
          </div>
          <div className="h-12 border-t border-dotted border-slate-300 flex items-center justify-center">
            {customerSignature ? (
              <img src={customerSignature} alt="Customer Sig" className="max-h-10 max-w-full object-contain" />
            ) : (
              <span className="inline-flex items-center text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-2.5 py-0.5">
                Pending Signature
              </span>
            )}
          </div>
        </div>

      </div>

    </div>
  );
}
