'use client';

import type { IdCheckMethod } from '@ticketpay/shared';
import { ScanText } from 'lucide-react';
import { useEffect, useState } from 'react';
import { compareIdName, type IdNameOutcome, type IdNameResult } from '@/lib/id-name-match';
import { closeIdReader, readIdCard } from '@/lib/id-ocr';
import { useHydrated } from '@/lib/use-hydrated';
import { IdCardCamera } from './id-card-camera';
import { Button } from './ui';


const METHOD: Record<IdNameOutcome, IdCheckMethod> = { MATCH: 'OCR_MATCH', PARTIAL: 'OCR_PARTIAL', NO_MATCH: 'OCR_NO_MATCH', UNREADABLE: 'VISUAL' };

const VIEW: Record<IdNameOutcome, { title: string; tone: string; advice: string }> = {
  MATCH: { title: 'Name matches', tone: 'border-status-success bg-status-success-soft', advice: 'Now check that the photo on the card is the person in front of you.' },
  PARTIAL: { title: 'Name partly matches', tone: 'border-status-warning bg-status-warning-soft', advice: 'Compare the names by eye: a word may be missing or misread.' },
  NO_MATCH: { title: 'Name does not match', tone: 'border-status-danger bg-status-danger-soft', advice: 'Read the card yourself. If the name really differs, do not admit.' },
  UNREADABLE: { title: 'Could not read the name', tone: 'border-line bg-bg-muted', advice: 'Scan again with the card filling the frame and no glare, or compare by eye.' },
};

/**
 * Help for the ID check: staff photograph the card and this phone reads it.
 *
 * When the holder registered a NIK (`onNik` given), only the NIK matters: it is handed over for the
 * server to compare with the holder's fingerprint and never shown. Names are not compared then, because
 * OCR misreads them too often to be useful ("JUND MUHAMMAD ALLZ AS") and the NIK is exact.
 * Otherwise the name is compared with the ticket holder here and the verdict shown.
 * The photo and the rest of the text are discarded at once. Staff still compare the photo with the person.
 */
export function IdNameScan({
  holderName,
  onResult,
  onNik,
  onCameraChange,
}: {
  holderName: string;
  onResult: (method: IdCheckMethod) => void;
  /** Receives the NIK read from the card, or null when it could not be read. */
  onNik?: (nik: string | null) => void;
  /** Tells the gate scanner to release its own camera while the card camera is open. */
  onCameraChange?: (open: boolean) => void;
}) {
  const hydrated = useHydrated();
  const [state, setState] = useState<
    { kind: 'idle' } | { kind: 'reading'; progress: number } | { kind: 'done'; result: IdNameResult } | { kind: 'nik-read' } | { kind: 'error'; message: string }
  >({ kind: 'idle' });

  // Release the OCR engine when the scanner page closes.
  useEffect(() => () => void closeIdReader(), []);

  const [camera, setCameraOpen] = useState(false);
  const setCamera = (open: boolean) => {
    setCameraOpen(open);
    onCameraChange?.(open);
  };

  const onPhoto = async (photo: HTMLCanvasElement | File) => {
    setCamera(false);
    setState({ kind: 'reading', progress: 0 });
    try {
      const read = await readIdCard(photo, { cropped: photo instanceof HTMLCanvasElement, onProgress: (p) => setState({ kind: 'reading', progress: p }) });
      if (onNik) {
        // The server compares the NIK; the scanner shows its answer.
        setState({ kind: 'nik-read' });
        onNik(read.nik);
        return;
      }
      const result = compareIdName(holderName, read.text);
      setState({ kind: 'done', result });
      onResult(METHOD[result.outcome]);
    } catch (err) {
      setState({ kind: 'error', message: err instanceof Error && err.name === 'IdPhotoError' ? err.message : 'The reader could not start on this device. Compare the name by eye.' });
      onResult('VISUAL');
      onNik?.(null);
    }
  };

  const busy = state.kind === 'reading';
  return (
    <div className="space-y-3 rounded-md border border-line p-3" data-id-scan={state.kind === 'done' ? state.result.outcome : state.kind}>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="secondary" className="px-4 py-2" disabled={busy || !hydrated} onClick={() => setCamera(true)}>
          <ScanText size={18} aria-hidden />
          {state.kind === 'idle' ? (onNik ? 'Scan ID card' : 'Read name from ID card') : 'Scan again'}
        </Button>
        <span className="text-caption text-ink-secondary">
          {onNik ? 'Reads the NIK.' : 'Optional.'} The photo is read on this phone, never uploaded or stored.
        </span>
      </div>

      {camera && <IdCardCamera onCapture={(p) => void onPhoto(p)} onClose={() => setCamera(false)} />}
      {busy && (
        <p role="status" className="text-body-sm text-ink-secondary">
          Reading the card{state.progress > 0 ? ` (${Math.round(state.progress * 100)}%)` : '. The first time loads the reader, about 4 MB'}…
        </p>
      )}
      {state.kind === 'error' && (
        <p role="alert" className="text-body-sm text-status-danger">
          {state.message}
        </p>
      )}
      {state.kind === 'done' && (
        <div role="status" className={`space-y-1 rounded-md border-l-4 px-3 py-2 text-body-sm ${VIEW[state.result.outcome].tone}`}>
          <p className="text-label">{VIEW[state.result.outcome].title}</p>
          {state.result.readName && (
            <p>
              Card reads <span className="font-medium">{state.result.readName}</span> · ticket holder <span className="font-medium">{holderName}</span>
            </p>
          )}
          <p className="text-ink-secondary">{VIEW[state.result.outcome].advice}</p>
        </div>
      )}
    </div>
  );
}
