'use client';

import { Camera, ImageUp, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { warmUpIdReader } from '@/lib/id-ocr';
import { Button } from './ui';

/** ID-1 cards (KTP, SIM) are 85.6 × 54 mm. */
const CARD_RATIO = 85.6 / 54;
/** Share of the preview width the guide frame takes. */
const FRAME_WIDTH = 0.88;

/**
 * Full-screen camera with a card-shaped guide. The capture is cropped to the guide at the camera's
 * full resolution, so the reader gets the card alone, the right way up and large: the main reasons a
 * plain phone photo fails. The image stays in this browser. Falls back to choosing a photo when the
 * camera cannot be opened (no HTTPS, permission refused, camera busy).
 */
export function IdCardCamera({ onCapture, onClose, title = 'Scan ID card' }: { onCapture: (photo: HTMLCanvasElement | File) => void; onClose: () => void; title?: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<{ kind: 'starting' } | { kind: 'on' } | { kind: 'unavailable'; reason: string }>({ kind: 'starting' });

  useEffect(() => {
    warmUpIdReader();
    let stream: MediaStream | null = null;
    let cancelled = false;
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setState({ kind: 'unavailable', reason: 'This browser cannot open the camera here (it needs HTTPS). Choose a photo instead.' });
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 2560 }, height: { ideal: 1440 } },
          audio: false,
        });
        if (cancelled) return stream.getTracks().forEach((t) => t.stop());
        // Continuous autofocus where the camera supports it; small print needs a sharp image.
        const [track] = stream.getVideoTracks();
        await track
          ?.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] })
          .catch(() => undefined);
        if (video.current) {
          video.current.srcObject = stream;
          await video.current.play().catch(() => undefined);
        }
        setState({ kind: 'on' });
      } catch (err) {
        const name = err instanceof DOMException ? err.name : '';
        setState({
          kind: 'unavailable',
          reason:
            name === 'NotAllowedError'
              ? 'Camera permission was refused. Allow it in the browser settings, or choose a photo instead.'
              : name === 'NotReadableError'
                ? 'The camera is busy in another app or tab. Close it, or choose a photo instead.'
                : 'The camera could not be opened. Choose a photo instead.',
        });
      }
    })();
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // Close with Escape.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const capture = () => {
    const v = video.current;
    if (!v || v.videoWidth === 0) return;
    let w = v.videoWidth * FRAME_WIDTH;
    let h = w / CARD_RATIO;
    if (h > v.videoHeight * 0.9) {
      h = v.videoHeight * 0.9;
      w = h * CARD_RATIO;
    }
    // A little margin around the guide, in case the card is not exactly inside it.
    const mx = w * 0.04;
    const my = h * 0.06;
    const sx = Math.max(0, (v.videoWidth - w) / 2 - mx);
    const sy = Math.max(0, (v.videoHeight - h) / 2 - my);
    const sw = Math.min(v.videoWidth - sx, w + 2 * mx);
    const sh = Math.min(v.videoHeight - sy, h + 2 * my);
    const c = document.createElement('canvas');
    c.width = Math.round(sw);
    c.height = Math.round(sh);
    c.getContext('2d')!.drawImage(v, sx, sy, sw, sh, 0, 0, c.width, c.height);
    onCapture(c);
  };

  // Rendered at the end of <body>, so no ancestor's layout can clip or offset the full-screen view.
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-50 flex flex-col bg-black text-white">
      <div className="flex items-center justify-between px-4 py-3">
        <p className="text-label">{title}</p>
        <button type="button" onClick={onClose} className="rounded-md p-2 hover:bg-white/10" aria-label="Close camera">
          <X size={22} aria-hidden />
        </button>
      </div>

      <div className="relative flex min-h-0 flex-1 items-center justify-center">
        <div className="relative w-full max-w-3xl">
          <video ref={video} muted playsInline className={state.kind === 'on' ? 'block h-auto w-full' : 'hidden'} aria-label="Camera preview" />
          {state.kind === 'on' && (
            <div
              aria-hidden
              className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-xl border-4 border-white shadow-[0_0_0_9999px_rgba(0,0,0,0.55)]"
              style={{ width: `${FRAME_WIDTH * 100}%`, aspectRatio: `${CARD_RATIO}` }}
            />
          )}
          {state.kind !== 'on' && <p className="px-6 py-16 text-center text-body-sm text-white/80">{state.kind === 'starting' ? 'Opening the camera…' : state.reason}</p>}
        </div>
      </div>

      <div className="space-y-3 px-4 pb-6 pt-3">
        {state.kind === 'on' && (
          <ul className="space-y-1 text-caption text-white/80">
            <li>Fill the frame with the card, text the right way up.</li>
            <li>Tilt the card slightly if light reflects off the plastic over the NIK.</li>
            <li>Hold still until the text looks sharp, then capture.</li>
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-3">
          {state.kind === 'on' && (
            <Button variant="accent" onClick={capture} className="min-w-40">
              <Camera size={18} aria-hidden />
              Capture
            </Button>
          )}
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-white/40 px-4 py-3 text-label hover:bg-white/10">
            <ImageUp size={18} aria-hidden />
            Choose a photo instead
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onCapture(f);
              }}
            />
          </label>
        </div>
      </div>
    </div>,
    document.body,
  );
}
