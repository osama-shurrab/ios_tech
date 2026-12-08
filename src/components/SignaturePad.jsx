import React, { useRef, useEffect, useState, useCallback } from 'react';
import { RotateCcw, Check, PenTool, X, Edit3 } from 'lucide-react';

export default function SignaturePad({
  label,
  sublabel,
  nameValue,
  onNameChange,
  namePlaceholder,
  onSave,
  initialData,
  required = false,
  canvasHeight = 'h-44 sm:h-52',
  placeholderTitle,
  placeholderSubtitle,
  fullscreenTitle
}) {
  const fullCanvasRef = useRef(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [signatureData, setSignatureData] = useState(initialData || '');
  const [hasSignature, setHasSignature] = useState(Boolean(initialData));
  const [lastPos, setLastPos] = useState({ x: 0, y: 0 });
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Sync with incoming initialData prop
  useEffect(() => {
    if (initialData !== undefined) {
      setSignatureData(initialData || '');
      setHasSignature(Boolean(initialData));
    }
  }, [initialData]);

  // Setup high-DPI canvas
  const setupCanvas = useCallback((targetCanvas, existingDataUrl) => {
    if (!targetCanvas) return;

    const rect = targetCanvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;

    targetCanvas.width = rect.width * dpr;
    targetCanvas.height = rect.height * dpr;

    const ctx = targetCanvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 4.0;
    ctx.strokeStyle = '#020617';

    if (existingDataUrl) {
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 0, 0, rect.width, rect.height);
      };
      img.src = existingDataUrl;
    }
  }, []);

  // When opening fullscreen, initialize the drawing canvas
  useEffect(() => {
    if (isFullscreen && fullCanvasRef.current) {
      const timer = setTimeout(() => {
        setupCanvas(fullCanvasRef.current, signatureData);
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [isFullscreen, setupCanvas, signatureData]);

  const getCanvasCoords = (e, targetCanvas) => {
    const canvas = targetCanvas;
    const rect = canvas.getBoundingClientRect();
    const clientX = e.clientX !== undefined ? e.clientX : (e.touches && e.touches[0].clientX);
    const clientY = e.clientY !== undefined ? e.clientY : (e.touches && e.touches[0].clientY);
    return {
      x: clientX - rect.left,
      y: clientY - rect.top
    };
  };

  const startDrawing = (e, targetCanvas) => {
    e.preventDefault();
    const coords = getCanvasCoords(e, targetCanvas);
    setIsDrawing(true);
    setLastPos(coords);
  };

  const draw = (e, targetCanvas) => {
    if (!isDrawing) return;
    e.preventDefault();
    const ctx = targetCanvas.getContext('2d');
    const coords = getCanvasCoords(e, targetCanvas);

    ctx.beginPath();
    ctx.moveTo(lastPos.x, lastPos.y);
    ctx.lineTo(coords.x, coords.y);
    ctx.stroke();

    setLastPos(coords);
    if (!hasSignature) setHasSignature(true);
  };

  const stopDrawing = (e, targetCanvas) => {
    if (!isDrawing) return;
    e.preventDefault();
    setIsDrawing(false);

    if (targetCanvas) {
      setHasSignature(true);
    }
  };

  // Auto-crop empty transparent margins so the signature expands boldly inside containers
  const getTrimmedDataUrl = (targetCanvas) => {
    if (!targetCanvas) return '';
    try {
      const ctx = targetCanvas.getContext('2d');
      const width = targetCanvas.width;
      const height = targetCanvas.height;
      const imgData = ctx.getImageData(0, 0, width, height);
      const data = imgData.data;

      let minX = width;
      let minY = height;
      let maxX = 0;
      let maxY = 0;
      let hasPixels = false;

      // Scan for drawn pixels (alpha > 15)
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const alpha = data[(y * width + x) * 4 + 3];
          if (alpha > 15) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
            hasPixels = true;
          }
        }
      }

      if (!hasPixels) return '';

      // Add a slight 10px margin around strokes
      const pad = 10;
      minX = Math.max(0, minX - pad);
      minY = Math.max(0, minY - pad);
      maxX = Math.min(width, maxX + pad);
      maxY = Math.min(height, maxY + pad);

      const trimmedW = maxX - minX;
      const trimmedH = maxY - minY;

      const trimmedCanvas = document.createElement('canvas');
      trimmedCanvas.width = trimmedW;
      trimmedCanvas.height = trimmedH;
      const trimmedCtx = trimmedCanvas.getContext('2d');
      trimmedCtx.drawImage(
        targetCanvas,
        minX, minY, trimmedW, trimmedH,
        0, 0, trimmedW, trimmedH
      );

      return trimmedCanvas.toDataURL('image/png');
    } catch (err) {
      return targetCanvas.toDataURL('image/png');
    }
  };

  const clearCanvas = (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (fullCanvasRef.current) {
      const ctx = fullCanvasRef.current.getContext('2d');
      ctx.clearRect(0, 0, fullCanvasRef.current.width, fullCanvasRef.current.height);
    }
    setSignatureData('');
    setHasSignature(false);
    if (onSave) onSave('');
  };

  const handleDone = () => {
    if (fullCanvasRef.current && hasSignature) {
      const dataUrl = getTrimmedDataUrl(fullCanvasRef.current);
      if (dataUrl) {
        setSignatureData(dataUrl);
        if (onSave) onSave(dataUrl);
      }
    }
    setIsFullscreen(false);
  };

  const handleClose = () => {
    if (fullCanvasRef.current && hasSignature) {
      const dataUrl = getTrimmedDataUrl(fullCanvasRef.current);
      if (dataUrl) {
        setSignatureData(dataUrl);
        if (onSave) onSave(dataUrl);
      }
    }
    setIsFullscreen(false);
  };

  return (
    <div className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 shadow-sm transition-all focus-within:ring-2 focus-within:ring-emerald-500/20 focus-within:border-emerald-500">
      
      {/* Top Header */}
      <div className="flex items-center justify-between mb-3">
        <div>
          <label className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <PenTool className="w-4 h-4 text-emerald-600" />
            <span>{label}</span>
            {required && <span className="text-red-500">*</span>}
          </label>
          {sublabel && <p className="text-xs text-slate-500 mt-0.5">{sublabel}</p>}
        </div>

        <div className="flex items-center gap-2">
          {hasSignature ? (
            <>
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                <Check className="w-3 h-3 stroke-[3]" /> Signed
              </span>
              <button
                type="button"
                onClick={clearCanvas}
                className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-700 bg-rose-50 hover:bg-rose-100 px-2.5 py-1 rounded-lg transition-colors"
                title="Clear Signature"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            </>
          ) : required ? (
            <span className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
              Required
            </span>
          ) : null}
        </div>
      </div>

      {/* Name Input */}
      {onNameChange && (
        <div className="mb-3">
          <input
            type="text"
            value={nameValue || ''}
            onChange={(e) => onNameChange(e.target.value)}
            placeholder={namePlaceholder || 'Full Name'}
            className="w-full text-sm px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 font-medium"
          />
        </div>
      )}

      {/* Interactive Locked Signing Box (Tapping opens Fullscreen; scrolling passes through naturally without drawing) */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => setIsFullscreen(true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setIsFullscreen(true);
          }
        }}
        className={`relative ${canvasHeight} border-2 border-dashed rounded-2xl overflow-hidden cursor-pointer select-none transition-all flex flex-col items-center justify-center p-3 text-center ${
          hasSignature
            ? 'border-emerald-400 bg-emerald-50/20 hover:border-emerald-500 hover:bg-emerald-50/40 shadow-xs'
            : 'border-slate-300 bg-slate-50 hover:border-emerald-400 hover:bg-emerald-50/30'
        }`}
        title="Tap to sign or edit in full screen"
      >
        {hasSignature && signatureData ? (
          <div className="relative w-full h-full flex items-center justify-center">
            <img
              src={signatureData}
              alt={label}
              className="max-h-full max-w-full object-contain filter contrast-125"
            />
            <div className="absolute top-1 right-1 bg-white/90 backdrop-blur-xs text-slate-700 border border-slate-200 text-[10px] font-bold px-2 py-0.5 rounded-full shadow-xs flex items-center gap-1">
              <Edit3 className="w-3 h-3 text-emerald-600" />
              <span>Tap to edit</span>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center pointer-events-none px-4">
            <div className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mb-1.5">
              <PenTool className="w-5 h-5" />
            </div>
            <span className="text-xs sm:text-sm font-extrabold text-slate-600">
              {placeholderTitle || 'Tap to Sign'}
            </span>
          </div>
        )}

        <div className="absolute bottom-3 left-6 right-6 border-b border-slate-300 pointer-events-none opacity-40"></div>
      </div>

      {/* Fullscreen Signing Modal */}
      {isFullscreen && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex flex-col justify-between p-3 sm:p-6 animate-fade-in select-none">
          
          {/* Fullscreen Header */}
          <div className="flex items-center justify-between bg-white rounded-2xl px-4 sm:px-6 py-3 shadow-lg mb-3">
            <div>
              <h3 className="text-base sm:text-lg font-black text-slate-900 flex items-center gap-2">
                <PenTool className="w-5 h-5 text-emerald-600" />
                <span>{label}</span>
              </h3>
            </div>

            <div className="flex items-center gap-2 sm:gap-3">
              <button
                type="button"
                onClick={clearCanvas}
                className="px-5 sm:px-6 py-2.5 sm:py-3 text-sm sm:text-base font-black text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-2xl transition-all active:scale-95 flex items-center gap-2"
              >
                <RotateCcw className="w-4 h-4 sm:w-5 sm:h-5" />
                <span>Clear</span>
              </button>

              <button
                type="button"
                onClick={handleDone}
                className="px-6 sm:px-8 py-2.5 sm:py-3 text-sm sm:text-base font-black text-white bg-emerald-600 hover:bg-emerald-500 shadow-md shadow-emerald-600/30 rounded-2xl transition-all active:scale-95 flex items-center gap-2"
              >
                <Check className="w-5 h-5 stroke-[3]" />
                <span>Done</span>
              </button>

              <button
                type="button"
                onClick={handleClose}
                className="p-2 sm:p-2.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-2xl transition-colors ml-1"
                title="Close"
              >
                <X className="w-6 h-6" />
              </button>
            </div>
          </div>

          {/* Fullscreen Canvas Area */}
          <div className="flex-1 bg-white rounded-3xl border-2 border-emerald-500 shadow-2xl relative overflow-hidden flex flex-col">
            <canvas
              ref={fullCanvasRef}
              className="w-full h-full block cursor-crosshair touch-none"
              onMouseDown={(e) => startDrawing(e, fullCanvasRef.current)}
              onMouseMove={(e) => draw(e, fullCanvasRef.current)}
              onMouseUp={(e) => stopDrawing(e, fullCanvasRef.current)}
              onMouseLeave={(e) => stopDrawing(e, fullCanvasRef.current)}
              onTouchStart={(e) => startDrawing(e, fullCanvasRef.current)}
              onTouchMove={(e) => draw(e, fullCanvasRef.current)}
              onTouchEnd={(e) => stopDrawing(e, fullCanvasRef.current)}
            />

            {!hasSignature && (
              <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center text-slate-400 px-4 text-center">
                <PenTool className="w-10 h-10 mb-2 opacity-25 text-emerald-600 animate-pulse" />
                <span className="text-sm sm:text-base font-bold text-slate-400">
                  {placeholderTitle || 'Sign here'}
                </span>
              </div>
            )}

            <div className="absolute bottom-12 left-10 right-10 border-b-2 border-slate-200 pointer-events-none opacity-60"></div>
          </div>

        </div>
      )}

    </div>
  );
}
