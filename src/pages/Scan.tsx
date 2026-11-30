import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, ApiError, inApp, type Machine, type MultiStation } from '../api';
import { CameraIcon, ChevronRight, PlusIcon } from '../components/Icons';
import { Header } from '../components/Layout';
import { MachineIcon } from '../components/MachineIcons';
import { decodeImageFile, LiveScanner, Viewfinder } from '../components/QrScanner';

type Status = { kind: 'idle' } | { kind: 'looking' } | { kind: 'unknown'; value: string; message: string } | { kind: 'error'; message: string }
  | { kind: 'choose'; group: MultiStation };

// Native apps use the platform scanner; this throws on desktop, where we fall back to the web camera. Windowed puts
// the camera behind the page so the Viewfinder can be drawn over it.
async function nativeScan(): Promise<string | null> {
  const { scan, Format, checkPermissions, requestPermissions } = await import('@tauri-apps/plugin-barcode-scanner');
  let permission = await checkPermissions();
  if (permission !== 'granted') permission = await requestPermissions();
  if (permission !== 'granted') throw new Error('Camera permission was not granted');
  const result = await scan({ formats: [Format.QRCode], windowed: true });
  return result?.content ?? null;
}

export function Scan() {
  const navigate = useNavigate();
  // Set when scanning from a workout page, so the machine is added to that workout (which may be back-dated).
  const workoutId = Number(useSearchParams()[0].get('workout')) || undefined;
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const [code, setCode] = useState('');
  const [useLive, setUseLive] = useState(!inApp && window.isSecureContext && Boolean(navigator.mediaDevices));
  const fileRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const [nativeOpen, setNativeOpen] = useState(false);

  const lookup = useCallback(async (value: string) => {
    setStatus({ kind: 'looking' });
    try {
      const m = await api<Machine | { multi_station: MultiStation }>('/api/machines/scan', { body: { qr: value } });
      if ('multi_station' in m) return setStatus({ kind: 'choose', group: m.multi_station });
      navigate(`/machines/${m.id}`, { replace: true, state: { scanned: true, discovered: m.discovered, workoutId } });
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) setStatus({ kind: 'unknown', value, message: err.message });
      else setStatus({ kind: 'error', message: (err as Error).message });
    }
  }, [navigate, workoutId]);

  const onCameraError = useCallback((message: string) => {
    setUseLive(false);
    setStatus({ kind: 'error', message });
  }, []);

  // The native camera stays on until it's closed. Leaving the page (the back button) or the app must close it, or
  // the camera keeps running behind the app.
  const scanning = useRef(false);
  async function startNative() {
    scanning.current = true;
    setNativeOpen(true);
    try {
      const value = await nativeScan();
      if (value) lookup(value);
    } catch (err) {
      const message = String((err as Error)?.message ?? err);
      // No native scanner on desktop builds: use the webview camera instead.
      if (/not (found|allowed|implemented)|unknown|plugin/i.test(message)) setUseLive(true);
      else if (!/cancel/i.test(message)) setStatus({ kind: 'error', message });
    } finally {
      scanning.current = false;
      setNativeOpen(false);
    }
  }
  function closeNative() {
    setNativeOpen(false);
    if (!scanning.current) return;
    import('@tauri-apps/plugin-barcode-scanner').then((s) => s.cancel()).catch(() => {});
  }

  const autoStarted = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    if (inApp && !autoStarted.current) {
      autoStarted.current = true;
      startNative();
    }
    const onVisibility = () => { if (document.hidden) closeNative(); };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      mounted.current = false;
      document.removeEventListener('visibilitychange', onVisibility);
      // Deferred so React's development double-mount doesn't close the scanner it has just opened.
      setTimeout(() => { if (!mounted.current) closeNative(); });
    };
  }, []);

  async function onPhoto(file: File | undefined) {
    if (!file) return;
    setStatus({ kind: 'looking' });
    const value = await decodeImageFile(file).catch(() => null);
    if (value) lookup(value);
    else setStatus({ kind: 'error', message: "Couldn't find a QR code in that photo. Try again closer to the sticker." });
  }

  function onManual(e: FormEvent) {
    e.preventDefault();
    if (code.trim()) lookup(code.trim());
  }

  return (
    <>
      {nativeOpen && <Viewfinder onClose={closeNative} onManual={() => { closeNative(); codeRef.current?.focus(); }} />}
      <Header title="Scan a machine" back={Boolean(workoutId)} />
      <main className="page">
        {status.kind === 'unknown' ? (
          <div className="card stack">
            <h2>New machine</h2>
            <p className="muted">{status.message}. The code says:</p>
            {/* Shown as text only: we never open links from unknown QR codes. */}
            <p className="mono" style={{ wordBreak: 'break-all', fontSize: '0.875rem' }}>{status.value}</p>
            <button className="btn primary block" onClick={() => navigate(`/machines/new?qr=${encodeURIComponent(status.value)}`)}>
              <PlusIcon />Add this machine
            </button>
            <button className="btn block" onClick={() => setStatus({ kind: 'idle' })}>Scan again</button>
          </div>
        ) : status.kind === 'choose' ? (
          <div className="stack">
            <div className="card stack">
              <h2>{status.group.name}</h2>
              <p className="muted">This code is on every station. Pick the exercise you're doing.</p>
            </div>
            {status.group.stations.map((station) => (
              <section key={station.name} className="stack">
                <span className="label">{station.name}</span>
                <ul className="card flush list">
                  {station.machines.map((m) => (
                    <li key={m.id}>
                      <Link to={`/machines/${m.id}`} replace state={{ scanned: true, workoutId }} className="list-item">
                        <MachineIcon machine={m} />
                        <div className="grow">
                          <div className="primary">{m.name}</div>
                          {m.muscles && <div className="secondary">{m.muscles}</div>}
                        </div>
                        <ChevronRight className="chevron" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            <button className="btn block" onClick={() => setStatus({ kind: 'idle' })}>Scan again</button>
          </div>
        ) : (
          <>
            {useLive && status.kind !== 'looking' && <LiveScanner onResult={lookup} onError={onCameraError} />}
            {status.kind === 'looking' && <p className="muted">Looking up machine…</p>}
            {status.kind === 'error' && <p className="error" role="alert">{status.message}</p>}

            <div className="stack">
              {inApp && !useLive && (
                <button className="btn primary large block" onClick={startNative}><CameraIcon />Open scanner</button>
              )}
              <button className={`btn large block${!inApp && !useLive ? ' primary' : ''}`} onClick={() => fileRef.current?.click()}>
                <CameraIcon />Take a photo of the QR code
              </button>
              <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden
                onChange={(e) => { onPhoto(e.target.files?.[0]); e.target.value = ''; }} />
              {!inApp && !window.isSecureContext && (
                <p className="muted" style={{ fontSize: '0.875rem' }}>
                  Live scanning needs a secure connection. Open the HTTPS address (port 3931) to scan with the camera
                  view, or take a photo here instead.
                </p>
              )}
            </div>

            <form className="stack" onSubmit={onManual}>
              <span className="label">Or enter the code on the machine</span>
              <div className="row">
                <input ref={codeRef} className="input grow" placeholder="Machine code" autoCapitalize="characters" value={code}
                  onChange={(e) => setCode(e.target.value)} />
                <button className="btn">Find</button>
              </div>
            </form>
          </>
        )}
      </main>
    </>
  );
}
