import React, { useEffect, useRef, useState } from 'react';
import { Camera, Flashlight, X } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';

interface DetectedBarcode {
  rawValue?: string;
}

interface NativeBarcodeDetector {
  detect(source: HTMLVideoElement): Promise<DetectedBarcode[]>;
}

interface BarcodeDetectorCtor {
  new (options?: { formats?: string[] }): NativeBarcodeDetector;
}

interface MobileBarcodeScannerModalProps {
  onScanned: (code: string) => void;
  onClose: () => void;
}

export const MobileBarcodeScannerModal: React.FC<MobileBarcodeScannerModalProps> = ({
  onScanned,
  onClose,
}) => {
  const { isRtl } = useLanguage();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [torchOn, setTorchOn] = useState(false);
  const [hasTorch, setHasTorch] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const scannedRef = useRef(false);

  useEffect(() => {
    let active = true;
    let rafId = 0;

    const startCamera = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setError(
            isRtl
              ? 'الكاميرا غير متوفرة على هذا الجهاز. أدخل الباركود يدوياً بالأسفل.'
              : 'Camera access is not available here. Enter the barcode manually below.'
          );
          return;
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;

        const track = stream.getVideoTracks()[0];
        const caps = track?.getCapabilities?.() as { torch?: boolean } | undefined;
        if (caps?.torch) setHasTorch(true);

        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play();
        }

        const DetectorCtor = (window as Window & { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
        if (!DetectorCtor) {
          setError(
            isRtl
              ? 'جهازك لا يدعم المسح التلقائي عبر المتصفح. يمكنك إدخال الباركود يدوياً بالأسفل.'
              : 'Auto barcode detection is unavailable in this browser preview (works natively on Android WebView). Enter barcode below to test.'
          );
          return;
        }

        const detector = new DetectorCtor({
          formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'code_93', 'itf', 'qr_code'],
        });

        const scanLoop = async () => {
          if (!active || scannedRef.current) return;
          if (video && video.readyState >= 2) {
            try {
              const results = await detector.detect(video);
              const first = results.find((r) => r.rawValue && r.rawValue.trim());
              if (first?.rawValue) {
                scannedRef.current = true;
                navigator.vibrate?.(60);
                onScanned(first.rawValue.trim());
                return;
              }
            } catch {
              // ignore frame errors
            }
          }
          rafId = requestAnimationFrame(() => {
            void scanLoop();
          });
        };
        rafId = requestAnimationFrame(() => {
          void scanLoop();
        });
      } catch (err) {
        setError(
          err instanceof Error && err.name === 'NotAllowedError'
            ? isRtl
              ? 'يرجى السماح بصلاحية الكاميرا لمسح الباركود.'
              : 'Please allow Camera permission to scan barcodes.'
            : isRtl
              ? 'تعذر فتح الكاميرا. يمكنك إدخال الباركود يدوياً بالأسفل.'
              : 'Could not open camera. You can enter the barcode manually below.'
        );
      }
    };

    void startCamera();

    return () => {
      active = false;
      if (rafId) cancelAnimationFrame(rafId);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [isRtl, onScanned]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      const next = !torchOn;
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorchOn(next);
    } catch {
      // ignore unsupported torch
    }
  };

  return (
    <div className="fixed inset-0 z-[160] flex flex-col bg-slate-950 text-white">
      {/* Top Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between px-4 bg-slate-950/90">
        <div className="flex items-center gap-2">
          <Camera className="h-5 w-5 text-sky-400" />
          <span className="text-sm font-extrabold">
            {isRtl ? 'ماسح الباركود بالكاميرا' : 'Camera Barcode Scanner'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {hasTorch && (
            <button
              type="button"
              onClick={() => void toggleTorch()}
              className={`flex h-9 w-9 items-center justify-center rounded-full ${
                torchOn ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-white'
              }`}
              aria-label="Toggle flashlight"
            >
              <Flashlight className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white"
            aria-label="Close scanner"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Camera Viewfinder */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black">
        <video
          ref={videoRef}
          playsInline
          muted
          className="h-full w-full object-cover"
        />
        {/* Scan Reticle */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-6">
          <div className="relative h-48 w-64 rounded-3xl border-2 border-sky-400/90 shadow-[0_0_0_9999px_rgba(2,6,23,0.55)]">
            <div className="absolute inset-x-3 top-1/2 h-0.5 -translate-y-1/2 animate-pulse bg-red-500 shadow-[0_0_8px_#ef4444]" />
          </div>
          <p className="mt-4 rounded-full bg-slate-950/75 px-3.5 py-1.5 text-xs font-semibold text-slate-200">
            {isRtl ? 'وجّه الكاميرا نحو الباركود' : 'Point camera at product barcode'}
          </p>
        </div>
      </div>

      {/* Error / Manual Entry Fallback */}
      <div className="shrink-0 space-y-2.5 bg-slate-900 p-4 border-t border-slate-800">
        {error && (
          <div className="rounded-xl bg-amber-500/15 px-3 py-2 text-xs font-medium text-amber-200 ring-1 ring-amber-400/30">
            {error}
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (manualCode.trim()) onScanned(manualCode.trim());
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder={isRtl ? 'أو أدخل رقم الباركود يدوياً...' : 'Or type barcode manually...'}
            className="h-11 min-w-0 flex-1 rounded-2xl border border-slate-700 bg-slate-800 px-3.5 font-mono text-sm text-white placeholder:text-slate-400 focus:border-sky-400 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!manualCode.trim()}
            className="h-11 shrink-0 rounded-2xl bg-blue-600 px-4 text-xs font-extrabold text-white disabled:opacity-40"
          >
            {isRtl ? 'تأكيد' : 'Use'}
          </button>
        </form>
      </div>
    </div>
  );
};
