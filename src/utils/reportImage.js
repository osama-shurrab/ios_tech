import html2canvas from 'html2canvas';
import { TREATMENTS } from '../constants/treatments';

/**
 * Normalizes phone numbers to WhatsApp international format.
 * Defaults to Saudi Arabia (+966) if 05xxxxxxx or 5xxxxxxx is entered.
 */
export function formatWhatsAppPhone(phone) {
  if (!phone) return '';
  let cleaned = String(phone).trim().replace(/[^\d+]/g, '');

  if (cleaned.startsWith('+')) {
    cleaned = cleaned.substring(1);
  } else if (cleaned.startsWith('00')) {
    cleaned = cleaned.substring(2);
  }

  // Saudi Arabia special handling:
  // '05xxxxxxxx' (10 digits) -> '9665xxxxxxxx'
  if (cleaned.startsWith('05') && cleaned.length === 10) {
    cleaned = '966' + cleaned.substring(1);
  }
  // '5xxxxxxxx' (9 digits) -> '9665xxxxxxxx'
  else if (cleaned.startsWith('5') && cleaned.length === 9) {
    cleaned = '966' + cleaned;
  }

  return cleaned.replace(/\D/g, '');
}

/**
 * Friendly visual format for phone number display
 */
export function formatPhoneDisplay(phone) {
  const num = formatWhatsAppPhone(phone);
  if (!num) return '';
  if (num.startsWith('966') && num.length === 12) {
    // 966 5x xxx xxxx
    return `+966 ${num.substring(3, 5)} ${num.substring(5, 8)} ${num.substring(8)}`;
  }
  return `+${num}`;
}

/**
 * Captures an HTML element (the voucher) into a high-resolution PNG image
 */
export async function captureReportVoucher(element, scale = 2.2) {
  if (!element) {
    throw new Error('Voucher element not found in DOM');
  }

  // Wait for all nested images to complete loading
  const images = element.querySelectorAll('img');
  await Promise.all(
    Array.from(images).map(img => {
      if (img.complete && img.naturalHeight !== 0) return Promise.resolve();
      return new Promise((res) => {
        img.onload = () => res();
        img.onerror = () => res();
        // Safety timeout
        setTimeout(res, 1200);
      });
    })
  );

  const canvas = await html2canvas(element, {
    scale,
    useCORS: true,
    allowTaint: true,
    backgroundColor: '#ffffff',
    logging: false,
    scrollX: 0,
    scrollY: 0,
    imageTimeout: 10000,
  });

  const blob = await new Promise((resolve) => {
    canvas.toBlob((b) => resolve(b), 'image/png', 0.95);
  });

  const dataUrl = canvas.toDataURL('image/png');

  return { canvas, blob, dataUrl };
}

/**
 * Copies a PNG Blob directly to the system clipboard
 */
export async function copyImageToClipboard(blob) {
  if (!navigator.clipboard || !window.ClipboardItem) {
    return false;
  }
  try {
    const item = new ClipboardItem({ 'image/png': blob });
    await navigator.clipboard.write([item]);
    return true;
  } catch (err) {
    console.warn('Clipboard write failed:', err);
    return false;
  }
}

/**
 * Saves generated report PNG image to backend server
 */
export async function saveReportImageToServer(reportIdentifier, dataUrl) {
  if (!reportIdentifier || !dataUrl) return null;
  try {
    const res = await fetch(`/api/reports/${encodeURIComponent(reportIdentifier)}/image`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageData: dataUrl }),
    });
    if (!res.ok) throw new Error(`HTTP error ${res.status}`);
    const data = await res.json();
    return data.imageUrl || null;
  } catch (err) {
    console.warn('Could not save report image to server:', err);
    return null;
  }
}

/**
 * Builds the WhatsApp message text
 */
export function buildWhatsAppReportText(report) {
  if (!report) return '';

  const treatmentNames = (report.treatments || [])
    .map(t => {
      const item = TREATMENTS.find(x => x.id === t);
      return item ? `${item.ar} (${item.en})` : t;
    })
    .join(', ');

  const customerSignNameDisplay = (report.customer_name_sign && !report.customer_name_sign.startsWith('data:image'))
    ? report.customer_name_sign
    : report.customer_name;

  let text = `📋 *تقرير خدمة مكافحة الحشرات | Safety Zone Service Report*\n` +
    `🔢 *رقم التقرير (No):* #${report.report_number}\n` +
    `📅 *التاريخ (Date):* ${report.date}\n` +
    `🏢 *العميل (Customer):* ${report.customer_name}\n` +
    `📍 *الموقع (Location):* ${report.location}\n` +
    `🛡️ *نوع المكافحة (Treatments):* ${treatmentNames}\n` +
    `📝 *النتائج والملاحظات (Remarks):* ${report.results_remarks || 'تمت الخدمة بنجاح حسب المعايير المعتمدة'}\n` +
    (report.customer_remarks ? `💬 *ملاحظات العميل:* ${report.customer_remarks}\n` : '') +
    `👨‍🔧 *الفني (Technician):* ${report.technician_name}\n` +
    `✍️ *اسم مستلم الخدمة:* ${customerSignNameDisplay}\n\n` +
    `شركة منطقة الأمان لمكافحة الحشرات - جدة\nجوال: 0506642146`;

  return text;
}

/**
 * Directly captures and downloads the voucher image
 */
export async function downloadReportImage(element, reportNumber = 'Report') {
  if (!element) {
    throw new Error('Voucher element not found');
  }
  const { blob } = await captureReportVoucher(element, 2.5);
  downloadImageBlob(blob, `SafetyZone-Report-${reportNumber}.png`);
  return true;
}

/**
 * Downloads a Blob as a file
 */
export function downloadImageBlob(blob, filename = 'SafetyZone-Report.png') {
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/**
 * Checks if device supports native file sharing
 */
export function isMobileShareSupported(file) {
  return Boolean(
    navigator.share &&
    navigator.canShare &&
    file &&
    navigator.canShare({ files: [file] })
  );
}

/**
 * Direct file share via native mobile OS
 */
export async function shareFileNative(file, title, text) {
  if (!navigator.share) return false;
  await navigator.share({
    files: [file],
    title: title || 'Safety Zone Service Report',
    text: text || '',
  });
  return true;
}
