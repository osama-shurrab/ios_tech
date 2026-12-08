import JSZip from 'jszip';
import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';
import { Filesystem, Directory } from '@capacitor/filesystem';
import templateImage from '/service-report-template.png';
import { TREATMENTS } from '../constants/treatments';

/**
 * Loads an image from URL or data-URI safely
 */
function loadImage(src) {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    // Only set crossOrigin for external HTTP URLs (not data or blob URIs)
    if (typeof src === 'string' && !src.startsWith('data:') && !src.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = (e) => {
      console.warn('Could not load image source into canvas:', typeof src === 'string' ? src.substring(0, 60) : src);
      resolve(null);
    };
    img.src = src;
    if (img.complete && img.naturalWidth) {
      resolve(img);
    }
  });
}

/**
 * Draws an image with object-fit: contain into bounding box (x, y, w, h),
 * aligning to bottom baseline (matching items-end)
 */
function drawContainedImage(ctx, img, x, y, maxWidth, maxHeight, alignBottom = true) {
  if (!img) return;
  const imgW = img.naturalWidth || img.width;
  const imgH = img.naturalHeight || img.height;
  if (!imgW || !imgH) return;

  const ratio = Math.min(maxWidth / imgW, maxHeight / imgH);
  const drawW = imgW * ratio;
  const drawH = imgH * ratio;
  const drawX = x + (maxWidth - drawW) / 2;
  const drawY = alignBottom ? y + (maxHeight - drawH) : y + (maxHeight - drawH) / 2;

  ctx.drawImage(img, drawX, drawY, drawW, drawH);
}

/**
 * Wraps text within maxWidth and line limit
 */
function drawWrappedText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 4) {
  if (!text) return;
  const rawLines = String(text).split('\n');
  let currentY = y;
  let linesDrawn = 0;

  for (const rawLine of rawLines) {
    if (linesDrawn >= maxLines) break;
    const words = rawLine.split(/\s+/).filter(Boolean);
    let line = '';

    for (let n = 0; n < words.length; n++) {
      const testLine = line + (line ? ' ' : '') + words[n];
      const metrics = ctx.measureText(testLine);
      if (metrics.width > maxWidth && n > 0) {
        ctx.fillText(line, x, currentY);
        line = words[n];
        currentY += lineHeight;
        linesDrawn++;
        if (linesDrawn >= maxLines - 1 && n < words.length - 1) {
          line += '...';
          break;
        }
      } else {
        line = testLine;
      }
    }
    if (line && linesDrawn < maxLines) {
      ctx.fillText(line, x, currentY);
      currentY += lineHeight;
      linesDrawn++;
    }
  }
}

/**
 * Draws a filled green circle with white checkmark
 */
function drawCheckmark(ctx, cx, cy, S) {
  const r = 9 * S;
  ctx.save();
  ctx.fillStyle = '#059669'; // Emerald 600
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  // White checkmark
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.8 * S;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 4.5 * S, cy + 0.2 * S);
  ctx.lineTo(cx - 1 * S, cy + 3.8 * S);
  ctx.lineTo(cx + 4.8 * S, cy - 3.8 * S);
  ctx.stroke();
  ctx.restore();
}

/**
 * Generates official report voucher on an HTML5 Canvas with exact template overlay
 * Template original dimensions: 762 x 1123
 */
export async function generateReportVoucherCanvas(report, scale = 2) {
  if (!report) throw new Error('Report data is required');

  const baseW = 762;
  const baseH = 1123;
  const S = scale;

  const canvas = document.createElement('canvas');
  canvas.width = baseW * S;
  canvas.height = baseH * S;
  const ctx = canvas.getContext('2d');

  // Fill crisp white background first
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // 1. Load base template image with robust fallbacks
  const candidateUrls = [
    templateImage,
    '/service-report-template.png',
    typeof window !== 'undefined' ? `${window.location.origin}/service-report-template.png` : null
  ].filter(Boolean);

  let templateImg = null;
  for (const url of candidateUrls) {
    templateImg = await loadImage(url);
    if (templateImg) break;
  }

  if (templateImg) {
    ctx.drawImage(templateImg, 0, 0, baseW * S, baseH * S);
  } else {
    console.error('Failed to load base template image from candidates:', candidateUrls);
  }

  // Pre-load signature images in parallel
  const [techSigImg, custNameSigImg, custSigImg] = await Promise.all([
    loadImage(report.technician_signature),
    report.customer_name_sign && String(report.customer_name_sign).startsWith('data:image')
      ? loadImage(report.customer_name_sign)
      : Promise.resolve(null),
    loadImage(report.customer_signature)
  ]);

  // 2. Report Serial # (Red Bold Monospace)
  // left: 16.0%, top: 18.2%
  ctx.save();
  ctx.fillStyle = '#dc2626'; // red-600
  ctx.font = `900 ${22 * S}px "Courier New", Courier, monospace`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(report.report_number || '', baseW * 0.160 * S, baseH * 0.182 * S);
  ctx.restore();

  // 3. Date (Blue-950 Bold - Matching Customer Name)
  // left: 62.0%, top: 21.5%
  ctx.save();
  ctx.fillStyle = '#172554'; // blue-950
  ctx.font = `bold ${16 * S}px "Cairo", "Segoe UI", Arial, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(report.date || '—', baseW * 0.620 * S, baseH * 0.215 * S);
  ctx.restore();

  // 4. Customer Name (Blue-950 Bold)
  // left: 28.0%, top: 26.0%
  ctx.save();
  ctx.fillStyle = '#172554'; // blue-950
  ctx.font = `bold ${17 * S}px "Cairo", "Segoe UI", Arial, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(report.customer_name || '—', baseW * 0.280 * S, baseH * 0.252 * S);
  ctx.restore();

  // 5. Location (Blue-950 Bold - Matching Customer Name)
  // left: 21.6%, top: 30.4%
  ctx.save();
  ctx.fillStyle = '#172554'; // blue-950
  ctx.font = `bold ${16 * S}px "Cairo", "Segoe UI", Arial, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(report.location || '—', baseW * 0.216 * S, baseH * 0.304 * S);
  ctx.restore();

  // 6. Treatment Checkmarks
  const treatmentPositions = {
    insect_spray: { left: 0.248, top: 0.382 },
    powder: { left: 0.247, top: 0.407 },
    gel: { left: 0.248, top: 0.434 },
    rat_control: { left: 0.247, top: 0.462 },
    fogging: { left: 0.672, top: 0.382 },
    termite_control: { left: 0.672, top: 0.407 },
    bed_bug_control: { left: 0.672, top: 0.434 },
    ant_control: { left: 0.672, top: 0.461 }
  };

  let selectedTreatments = report.treatments;
  if (typeof selectedTreatments === 'string') {
    try {
      selectedTreatments = JSON.parse(selectedTreatments);
    } catch (e) {
      selectedTreatments = selectedTreatments.split(',').map(s => s.trim());
    }
  }
  if (!Array.isArray(selectedTreatments)) {
    selectedTreatments = [];
  }

  for (const [tId, pos] of Object.entries(treatmentPositions)) {
    if (selectedTreatments.includes(tId)) {
      drawCheckmark(ctx, baseW * pos.left * S, baseH * pos.top * S, S);
    }
  }

  // 7. Other Treatment text
  if (selectedTreatments.includes('other')) {
    ctx.save();
    ctx.fillStyle = '#172554';
    ctx.font = `bold ${14 * S}px "Cairo", "Segoe UI", Arial, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(report.treatment_other || 'Selected', baseW * 0.200 * S, baseH * 0.489 * S);
    ctx.restore();
  }

  // 8. Results & Remarks
  // left: 9.5%, top: 56.5%, width: 81.0%, height: 8.2%
  ctx.save();
  ctx.fillStyle = '#172554'; // blue-950
  ctx.font = `600 ${15 * S}px "Cairo", "Segoe UI", Arial, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  drawWrappedText(
    ctx,
    report.results_remarks || '',
    baseW * 0.095 * S,
    baseH * 0.565 * S,
    baseW * 0.810 * S,
    22 * S,
    3
  );
  ctx.restore();

  // 9. Customer Remarks
  // left: 9.5%, top: 67.5%, width: 81.0%, height: 8.2%
  ctx.save();
  ctx.fillStyle = '#172554'; // blue-950
  ctx.font = `600 ${15 * S}px "Cairo", "Segoe UI", Arial, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  drawWrappedText(
    ctx,
    report.customer_remarks || '',
    baseW * 0.095 * S,
    baseH * 0.675 * S,
    baseW * 0.810 * S,
    22 * S,
    3
  );
  ctx.restore();

  // 10. Technician Name
  // left: 29.5%, top: 79.9%
  ctx.save();
  ctx.fillStyle = '#172554'; // blue-950
  ctx.font = `bold ${16 * S}px "Cairo", "Segoe UI", Arial, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(report.technician_name || '—').toUpperCase(), baseW * 0.295 * S, baseH * 0.799 * S);
  ctx.restore();

  // 11. Technician Signature
  // left: 56.5%, top: 76.8%, width: 34.0%, height: 5.6%
  if (techSigImg) {
    drawContainedImage(
      ctx,
      techSigImg,
      baseW * 0.565 * S,
      baseH * 0.768 * S,
      baseW * 0.340 * S,
      baseH * 0.056 * S,
      true
    );
  }

  // 12. Customer Name (Sign-off) - Aligned identical to Technician Name
  // left: 29.5%, top: 85.4%
  if (custNameSigImg) {
    drawContainedImage(
      ctx,
      custNameSigImg,
      baseW * 0.285 * S,
      baseH * 0.828 * S,
      baseW * 0.240 * S,
      baseH * 0.066 * S,
      true
    );
  } else if ((report.customer_name_sign && report.customer_name_sign.trim()) || report.customer_name) {
    const displayName = String(
      (report.customer_name_sign && report.customer_name_sign.trim()) ||
      report.customer_name ||
      ''
    ).trim();
    ctx.save();
    ctx.fillStyle = '#172554'; // blue-950
    ctx.font = `bold ${16 * S}px "Cairo", "Segoe UI", Arial, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(displayName.toUpperCase(), baseW * 0.295 * S, baseH * 0.854 * S);
    ctx.restore();
  }

  // 13. Customer Signature
  // left: 58.0%, top: 82.8%, width: 35.0%, height: 6.6%
  if (custSigImg) {
    drawContainedImage(
      ctx,
      custSigImg,
      baseW * 0.580 * S,
      baseH * 0.828 * S,
      baseW * 0.350 * S,
      baseH * 0.066 * S,
      true
    );
  }

  return canvas;
}

/**
 * Helper to trigger file download for a blob
 */
function triggerFileDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Checks if the current browser environment supports native file sharing
 */
export function isWebShareSupported() {
  if (typeof navigator === 'undefined' || !navigator.share) return false;
  return true;
}

/**
 * Shares the official voucher image using the Web Share API.
 * Opens the native share drawer (WhatsApp, Telegram, AirDrop, Messages, etc.).
 * Automatically falls back to downloading the PNG file if file sharing is not supported.
 */
export async function shareReportVoucherImage(report) {
  const canvas = await generateReportVoucherCanvas(report, 2);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png', 0.95));
  if (!blob) throw new Error('Could not generate voucher PNG image blob');

  const filename = `SafetyZone-Report-${report.report_number || 'Report'}.png`;
  const shareTitle = `Safety Zone Service Report #${report.report_number}`;
  const shareText = `Safety Zone Service Report #${report.report_number} - ${(report.customer_name_sign && !report.customer_name_sign.startsWith('data:image') && report.customer_name_sign.trim()) || report.customer_name || ''}`;

  if (Capacitor.isNativePlatform()) {
    try {
      const base64Data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const result = String(reader.result || '');
          const commaIdx = result.indexOf(',');
          resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
        };
        reader.onerror = () => reject(reader.error || new Error('Failed to encode PNG'));
        reader.readAsDataURL(blob);
      });

      await Filesystem.writeFile({
        path: filename,
        data: base64Data,
        directory: Directory.Cache
      });
      const uriResult = await Filesystem.getUri({
        path: filename,
        directory: Directory.Cache
      });

      await Share.share({
        title: shareTitle,
        text: shareText,
        files: [uriResult.uri],
        dialogTitle: 'Share Service Report'
      });
      return { shared: true };
    } catch (nativeErr) {
      if (String(nativeErr?.message || '').toLowerCase().includes('cancel')) {
        return { cancelled: true };
      }
      console.warn('Native Capacitor share failed:', nativeErr);
      throw nativeErr;
    }
  }

  const file = new File([blob], filename, { type: 'image/png' });

  // File sharing requires both Web Share support and a browser-approved file
  // payload. Browsers commonly expose `share` while rejecting file sharing.
  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({
        title: shareTitle,
        text: shareText,
        files: [file]
      });
      return { shared: true };
    } catch (shareErr) {
      if (shareErr.name === 'AbortError') {
        // User dismissed the share drawer without selecting an app
        return { cancelled: true };
      }
      console.warn('Native share failed, falling back to download:', shareErr);
    }
  }

  // Fallback: download PNG directly
  triggerFileDownload(blob, filename);
  return { shared: false, downloaded: true };
}

/**
 * Forces a direct download of the official voucher PNG file
 */
export async function generateReportVoucherBlob(report) {
  const canvas = await generateReportVoucherCanvas(report, 2);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png', 0.95));
  if (!blob) throw new Error('Could not generate voucher PNG image blob');
  return blob;
}

export async function downloadReportVoucherPNG(report) {
  const blob = await generateReportVoucherBlob(report);
  const filename = `SafetyZone-Report-${report.report_number || 'Report'}.png`;
  triggerFileDownload(blob, filename);
  return true;
}

function sanitizeArchiveName(name, fallback = 'Customer') {
  const cleaned = String(name || fallback)
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || fallback;
}

/**
 * Prompts the user (before any async fetch so user-gesture activation is preserved)
 * to pick a parent directory where the customer's normal folder will be created.
 */
export async function pickCustomerExportDirectory() {
  if (typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function') {
    return await window.showDirectoryPicker({ mode: 'readwrite' });
  }
  return null;
}

function buildUniqueReportPngFilename(report, index, usedFilenames) {
  const serial = sanitizeArchiveName(report.report_number || report.id || String(index + 1), String(index + 1));
  const datePart = sanitizeArchiveName(report.date || '', '');
  const baseName = datePart
    ? `SafetyZone-Report-#${serial}_${datePart}`
    : `SafetyZone-Report-#${serial}`;
  let filename = `${baseName}.png`;
  let suffix = 2;
  while (usedFilenames.has(filename)) {
    filename = `${baseName}_(${suffix}).png`;
    suffix += 1;
  }
  usedFilenames.add(filename);
  return filename;
}

/**
 * Exports all reports of a customer as PNG images into a normal folder
 * (using File System Access API when available, or sequential PNG downloads otherwise).
 */
export async function downloadCustomerFolderImages(customerName, reports, parentDirHandle, onProgress) {
  if (!Array.isArray(reports) || reports.length === 0) {
    throw new Error('No reports to export');
  }

  const safeFolderName = sanitizeArchiveName(customerName, 'Customer_Reports');
  const usedFilenames = new Set();

  if (parentDirHandle) {
    const folderHandle = await parentDirHandle.getDirectoryHandle(safeFolderName, { create: true });

    for (let i = 0; i < reports.length; i += 1) {
      const report = reports[i];
      onProgress?.({ current: i + 1, total: reports.length });

      const blob = await generateReportVoucherBlob(report);
      const filename = buildUniqueReportPngFilename(report, i, usedFilenames);
      const fileHandle = await folderHandle.getFileHandle(filename, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(blob);
      await writable.close();
    }

    return { mode: 'folder', count: reports.length, folderName: safeFolderName };
  }

  // Fallback for browsers without showDirectoryPicker (phones/Safari/Firefox/Brave):
  // always package as a single folder inside a .zip (never PNG-after-PNG)
  const zip = new JSZip();
  const folder = zip.folder(safeFolderName);

  for (let i = 0; i < reports.length; i += 1) {
    const report = reports[i];
    onProgress?.({ current: i + 1, total: reports.length });

    const blob = await generateReportVoucherBlob(report);
    const filename = buildUniqueReportPngFilename(report, i, usedFilenames);
    folder.file(filename, blob);
  }

  const zipBlob = await zip.generateAsync({
    type: 'blob',
    compression: 'STORE'
  });
  triggerFileDownload(zipBlob, `${safeFolderName}.zip`);
  return { mode: 'zip', count: reports.length, folderName: safeFolderName };
}
