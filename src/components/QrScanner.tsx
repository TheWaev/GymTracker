import jsQR from 'jsqr';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CloseIcon } from './Icons';

// Chrome on Android has a native detector; other browsers fall back to jsQR.
interface BarcodeDetectorLike { detect(src: CanvasImageSource): Promise<{ rawValue: string }[]> }
declare const BarcodeDetector: { new (opts: { formats: string[] }): BarcodeDetectorLike } | undefined;

function makeDetector(): BarcodeDetectorLike | null {
  try {
    return typeof BarcodeDetector === 'undefined' ? null : new BarcodeDetector({ formats: ['qr_code'] });
  } catch { return null; }
}

function decodeRegion(canvas: HTMLCanvasElement, src: CanvasImageSource, sx: number, sy: number, sw: number, sh: number, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(sw, sh));
  canvas.width = Math.round(sw * scale);
  canvas.height = Math.round(sh * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return jsQR(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' })?.data ?? null;
}

// Machine stickers are small, so try the whole photo and then tighter crops around the centre.
export async function decodeImageFile(file: File): Promise<string | null> {
  const bitmap = await createImageBitmap(file);
  const detector = makeDetector();
  if (detector) {
    const found = await detector.detect(bitmap).catch(() => []);
    if (found[0]) return found[0].rawValue;
  }
  const canvas = document.createElement('canvas');
  const { width: w, height: h } = bitmap;
  // [crop size, x offset, y offset] as fractions: whole photo, centre, then a 3×3 grid of overlapping halves.
  const regions: [number, number, number][] = [[1, 0, 0], [0.6, 0.2, 0.2]];
  for (const y of [0.25, 0, 0.5]) for (const x of [0.25, 0, 0.5]) regions.push([0.5, x, y]);
  // Several sizes per crop: at full resolution the texture around a sticker can hide it from jsQR.
  for (const [size, x, y] of regions) {
    for (const maxSide of [1200, 800, 600, 400]) {
      const result = decodeRegion(canvas, bitmap, w * x, h * y, w * size, h * size, maxSide);
      if (result) return result;
    }
  }
  return null;
}

export function LiveScanner({ onResult, onError }: { onResult: (value: string) => void; onError: (message: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const done = useRef(false);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer = 0;
    let cancelled = false;
    const canvas = document.createElement('canvas');
    const detector = makeDetector();

    async function tick() {
      const video = videoRef.current;
      if (cancelled || done.current || !video || video.readyState < 2) {
        if (!cancelled) timer = window.setTimeout(tick, 150);
        return;
      }
      let value: string | null = null;
      if (detector) {
        value = (await detector.detect(video).catch(() => []))[0]?.rawValue ?? null;
      } else {
        // Only look inside the on-screen reticle: faster, and the sticker fills more of the frame.
        const side = Math.min(video.videoWidth, video.videoHeight) * 0.7;
        value = decodeRegion(canvas, video, (video.videoWidth - side) / 2, (video.videoHeight - side) / 2, side, side, 720);
      }
      if (value && !cancelled) {
        done.current = true;
        navigator.vibrate?.(40);
        onResult(value);
        return;
      }
      timer = window.setTimeout(tick, 120);
    }

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
      .then(async (s) => {
        if (cancelled) { s.getTracks().forEach((t) => t.stop()); return; }
        stream = s;
        const video = videoRef.current!;
        video.srcObject = s;
        await video.play().catch(() => {});
        setReady(true);
        tick();
      })
      .catch((err: Error) => onError(err.name === 'NotAllowedError'
        ? 'Camera access was blocked. Allow it in your browser settings, or use a photo instead.'
        : `Couldn't start the camera (${err.message}).`));

    return () => {
      cancelled = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onResult, onError]);

  return (
    <div className="scanner">
      <video ref={videoRef} playsInline muted />
      <div className="reticle" />
      <div className="scanner-hint">{ready ? 'Point at the QR sticker on the machine' : 'Starting camera…'}</div>
    </div>
  );
}

// The app's scanner: the native camera runs behind a see-through page, and this draws the viewfinder over it, a square
// for the QR code with the rest of the picture dimmed. The page underneath is hidden while it shows.
export function Viewfinder({ onClose, onManual }: { onClose: () => void; onManual: () => void }) {
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('scanning');
    return () => root.classList.remove('scanning');
  }, []);

  return createPortal(
    <div className="viewfinder" role="dialog" aria-modal="true" aria-label="Scan a machine">
      <div className="viewfinder-bar">
        <button type="button" className="viewfinder-close" onClick={onClose} aria-label="Close the scanner"><CloseIcon /></button>
        <span>Scan a machine</span>
      </div>
      <div className="viewfinder-frame" aria-hidden="true">
        <i className="tl" /><i className="tr" /><i className="bl" /><i className="br" />
        <span className="viewfinder-line" />
      </div>
      <div className="viewfinder-foot">
        <p>Fit the QR code on the machine inside the box</p>
        <button type="button" className="btn large block viewfinder-manual" onClick={onManual}>Enter the code instead</button>
      </div>
    </div>,
    document.body,
  );
}
