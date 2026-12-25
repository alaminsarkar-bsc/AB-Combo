import { Html5Qrcode } from 'html5-qrcode';
import JsBarcode from 'jsbarcode';
import { Camera, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useBackHandler } from '../hooks/useMobileBack';
import { formatUserError } from '../utils/friendlyError';

interface BarcodeSvgProps {
  value: string;
  height?: number;
  width?: number;
  displayValue?: boolean;
  fontSize?: number;
  className?: string;
}

export function BarcodeSvg({
  value,
  height = 38,
  width = 1.5,
  displayValue = true,
  fontSize = 11,
  className = '',
}: BarcodeSvgProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!svgRef.current || !value) return;
    try {
      JsBarcode(svgRef.current, value, {
        format: 'CODE128',
        lineColor: '#0f172a',
        width,
        height,
        displayValue,
        fontSize,
        margin: 2,
        background: 'transparent',
      });
    } catch {
      // Fallback safely if invalid character
    }
  }, [value, height, width, displayValue, fontSize]);

  return <svg ref={svgRef} className={className} />;
}

/**
 * Hardware USB/Bluetooth Barcode Scanner Hook (Keyboard Wedge)
 * Detects rapid keystrokes (<45ms apart) terminating in Enter when not typing inside a form field.
 */
export function useBarcodeWedge(onScan: (code: string) => void, enabled = true) {
  const bufferRef = useRef('');
  const lastTimeRef = useRef(0);
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    if (!enabled) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';
      if (isInput && target?.getAttribute('data-barcode-input') !== 'true') {
        return;
      }

      const now = Date.now();
      if (now - lastTimeRef.current > 60) {
        bufferRef.current = '';
      }
      lastTimeRef.current = now;

      if (e.key === 'Enter') {
        const scanned = bufferRef.current.trim();
        bufferRef.current = '';
        if (scanned.length >= 4) {
          onScanRef.current(scanned);
        }
        return;
      }

      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        bufferRef.current += e.key;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled]);
}

interface CameraScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (code: string) => void;
  title?: string;
}

export function CameraScannerModal({
  open,
  onClose,
  onDetected,
  title = 'Barcode / QR Camera Scanner',
}: CameraScannerModalProps) {
  const [errorMsg, setErrorMsg] = useState('');
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const isRunningRef = useRef(false);
  const onDetectedRef = useRef(onDetected);
  const onCloseRef = useRef(onClose);
  onDetectedRef.current = onDetected;
  onCloseRef.current = onClose;
  const regionId = 'displaypro-qr-reader';
  useBackHandler(open, onClose);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    isRunningRef.current = false;
    setErrorMsg('');

    const safeStopAndClear = async (instance: Html5Qrcode | null) => {
      if (!instance) return;
      try {
        if (isRunningRef.current || instance.isScanning) {
          isRunningRef.current = false;
          await instance.stop();
        }
      } catch {
        // Ignore stop errors when scanner is not running or paused
      }
      try {
        instance.clear();
      } catch {
        // Ignore clear errors if DOM node is already unmounted
      }
    };

    const startScanner = async () => {
      let html5Qr: Html5Qrcode | null = null;
      try {
        if (cancelled) return;
        html5Qr = new Html5Qrcode(regionId);
        scannerRef.current = html5Qr;
        await html5Qr.start(
          { facingMode: 'environment' },
          { fps: 12, qrbox: { width: 250, height: 140 } },
          (decodedText) => {
            if (cancelled) return;
            cancelled = true;
            const cleanCode = decodedText.trim();
            void safeStopAndClear(html5Qr).finally(() => {
              onDetectedRef.current(cleanCode);
              onCloseRef.current();
            });
          },
          () => {
            // Ignore frame decode misses
          }
        );

        if (cancelled) {
          isRunningRef.current = true;
          await safeStopAndClear(html5Qr);
          scannerRef.current = null;
          return;
        }
        isRunningRef.current = true;
      } catch (err) {
        isRunningRef.current = false;
        await safeStopAndClear(html5Qr);
        if (!cancelled) {
          setErrorMsg(
            formatUserError(
              err,
              'en',
              'Camera access unavailable. You can still use a USB barcode scanner or type SKU directly.'
            )
          );
        }
      }
    };

    const timer = setTimeout(() => {
      void startScanner();
    }, 120);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      const current = scannerRef.current;
      scannerRef.current = null;
      void safeStopAndClear(current);
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 no-print">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <Camera className="w-4 h-4 text-blue-600" />
            <span>{title}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 space-y-3">
          <div
            id={regionId}
            className="w-full min-h-[260px] bg-slate-950 rounded-lg overflow-hidden flex items-center justify-center text-slate-400 text-xs"
          />
          {errorMsg && (
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300">
              {errorMsg}
            </div>
          )}
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Point camera at China box barcode, SKU label, or memo QR code.
          </p>
        </div>
      </div>
    </div>
  );
}
