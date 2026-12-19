import { useState, useEffect, useRef } from 'react';
import { FIELDS, VITALS, vitalSets } from '../components/crew/PtNotes';
import { readOrigamiLink } from '../lib/origamiQr';

// Opened on a Six Flags iPad by scanning a PT note's "QR for Origami" code
// (see lib/origamiQr.js). No sign-in and no requests: the patient data is
// in the link's #fragment, held only in memory here, and wiped by Clear,
// by the link's own expiry, or after IDLE_MS without a tap.

const IDLE_MS = 15 * 60 * 1000;

function CopyRow({ label, value, copied, onCopy }) {
  return (
    <button onClick={onCopy}
      className={`w-full flex items-center gap-3 text-left rounded-xl px-4 py-3 border ${copied ? 'bg-green-900/40 border-green-600' : 'bg-gray-800 border-gray-700 active:bg-gray-700'}`}>
      <div className="flex-1 min-w-0">
        <div className="text-gray-400 text-xs uppercase tracking-wider">{label}</div>
        <div className="text-white text-lg whitespace-pre-wrap break-words">{value}</div>
      </div>
      <span className={`flex-shrink-0 px-4 py-2 rounded-lg text-sm font-bold ${copied ? 'bg-green-600 text-white' : 'bg-blue-600 text-white'}`}>
        {copied ? '✓ Copied' : 'Copy'}
      </span>
    </button>
  );
}

export default function OrigamiCopy() {
  const [data, setData] = useState(() => readOrigamiLink(window.location.hash));
  const [copiedKey, setCopiedKey] = useState('');
  const [copyError, setCopyError] = useState('');
  const idleTimer = useRef(null);

  // Get the patient data out of the address bar (and this history entry)
  // straight away.
  useEffect(() => {
    if (window.location.hash) window.history.replaceState(null, '', window.location.pathname);
  }, []);

  const clear = (reason = 'cleared') => {
    setData({ error: reason });
    navigator.clipboard?.writeText?.('').catch(() => {});
  };

  // Wipe on the link's expiry and after a stretch with no taps.
  useEffect(() => {
    if (!data.fields) return;
    const bump = () => {
      clearTimeout(idleTimer.current);
      idleTimer.current = setTimeout(() => clear('idle'), IDLE_MS);
    };
    bump();
    const expTimer = setTimeout(() => clear('expired'), Math.max(0, data.exp - Date.now()));
    window.addEventListener('pointerdown', bump);
    return () => {
      clearTimeout(idleTimer.current);
      clearTimeout(expTimer);
      window.removeEventListener('pointerdown', bump);
    };
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  const copy = async (key, value) => {
    setCopyError('');
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
    } catch {
      setCopyError('Copy was blocked — press and hold the text to copy it instead.');
    }
  };

  if (!data.fields) {
    const msg = {
      expired: 'This link has expired. Make a new QR code from PT Notes on the phone.',
      idle: 'Cleared after 15 minutes with no activity. Scan the QR code again if you still need it.',
      cleared: 'Cleared. Scan the QR code again if you still need it.',
    }[data.error] || 'Nothing to show. Scan a PT Notes QR code with the iPad camera to open this page.';
    return (
      <div className="min-h-screen bg-gray-900 flex items-center justify-center p-6">
        <div className="max-w-md text-center space-y-3">
          <div className="text-4xl">📋</div>
          <div className="text-white text-xl font-bold">PT Notes → Origami</div>
          <p className="text-gray-400">{msg}</p>
        </div>
      </div>
    );
  }

  const f = data.fields;
  const sets = vitalSets(f);
  const rows = FIELDS.filter(x => !x.vital && f[x.key]);

  return (
    <div className="min-h-screen bg-gray-900">
      <div className="sticky top-0 z-10 bg-gray-900 border-b border-gray-700 px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-3 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-white font-bold text-lg truncate">📋 {f.title || 'PT Notes'}</div>
          <div className="text-gray-400 text-xs">Tap a field to copy it, then paste into Origami.</div>
        </div>
        <button onClick={() => clear()}
          className="flex-shrink-0 px-4 py-2.5 rounded-xl bg-red-900/50 border border-red-700 text-red-200 font-semibold text-sm">
          🗑 Clear
        </button>
      </div>
      <div className="max-w-2xl mx-auto p-4 space-y-2">
        {copyError && <p className="text-amber-400 text-sm">{copyError}</p>}
        {rows.map(x => (
          <CopyRow key={x.key} label={x.label} value={f[x.key]}
            copied={copiedKey === x.key} onCopy={() => copy(x.key, f[x.key])} />
        ))}
        {sets.map((s, i) => (
          <div key={i} className="pt-3 space-y-2">
            <div className="text-gray-300 text-sm font-semibold">
              Vitals{sets.length > 1 ? ` #${i + 1}` : ''}{s.vitals_time ? ` · ${s.vitals_time}` : ''}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {VITALS.filter(v => s[v.key]).map(v => {
                const key = `v${i}-${v.key}`;
                return <CopyRow key={key} label={v.label} value={s[v.key]}
                  copied={copiedKey === key} onCopy={() => copy(key, s[v.key])} />;
              })}
            </div>
          </div>
        ))}
        <p className="text-gray-500 text-xs pt-4">
          This page clears itself after 15 minutes with no taps. Tap Clear when you're done, then close the tab.
        </p>
      </div>
    </div>
  );
}
