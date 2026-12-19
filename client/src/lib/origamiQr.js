// PT note -> QR code -> copy page on a Six Flags iPad (/to-origami).
//
// The iPad's camera opens the link in Safari, and the page shows each field
// with a Copy button so the medic can paste it into the Origami app beside
// it in Split View. Origami has no way to take the data in directly.
//
// The patient data rides in the link's #fragment, which browsers never send
// to a server: cad.sfotems.com only ever sees a request for /to-origami.
// The QR is drawn on the phone, so nothing leaves it to make one either.
// The copy page strips the fragment from the address bar as soon as it
// loads, and refuses links older than LINK_TTL_MS, since Safari history on
// a shared tablet can keep the original address.
//
// The Listening report is left out on purpose: it's view-only in the app
// (no select/copy), and a copy page would defeat that.
import { prepareZXingModule, writeBarcode } from 'zxing-wasm/writer';
import wasmUrl from 'zxing-wasm/writer/zxing_writer.wasm?url';
import { PROD_URL } from './native';

// Same as licenseScan.js: serve the WASM from our own bundle, not a CDN.
prepareZXingModule({
  overrides: {
    locateFile: (path, prefix) => (path.endsWith('.wasm') ? wasmUrl : prefix + path),
  },
});

export const LINK_TTL_MS = 2 * 60 * 60 * 1000;
export const COPY_PATH = '/to-origami';

// Readable QR on a phone screen tops out well before the format's limit;
// past this the code gets too dense for an iPad camera at arm's length.
const MAX_LINK_CHARS = 1500;

const toB64Url = (str) => {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  bytes.forEach(b => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const fromB64Url = (s) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
};

// Only non-empty strings (and vitals sets) go in, to keep the code small.
function copyableFields(fields = {}) {
  const out = {};
  for (const [k, v] of Object.entries(fields)) {
    if (k === 'report' || k === 'vitals_more') continue;
    if (typeof v === 'string' && v.trim()) out[k] = v.trim();
  }
  const more = (Array.isArray(fields.vitals_more) ? fields.vitals_more : [])
    .map(s => Object.fromEntries(Object.entries(s || {}).filter(([, v]) => typeof v === 'string' && v.trim()).map(([k, v]) => [k, v.trim()])))
    .filter(s => Object.keys(s).some(k => k !== 'vitals_time'));
  if (more.length) out.vitals_more = more;
  return out;
}

function baseUrl() {
  const o = window.location.origin;
  // In the native app or anything odd, point at production.
  return /^https?:\/\//.test(o) && !window.Capacitor?.isNativePlatform?.() ? o : PROD_URL;
}

// Returns { url, svg } or throws an Error with a message for the medic.
export async function makeOrigamiQr(fields) {
  const payload = { v: 1, exp: Date.now() + LINK_TTL_MS, f: copyableFields(fields) };
  const url = `${baseUrl()}${COPY_PATH}#${toB64Url(JSON.stringify(payload))}`;
  if (url.length > MAX_LINK_CHARS) {
    throw new Error('This note is too long for one QR code. Shorten the longest fields (history, meds, other notes) and try again.');
  }
  // Low error correction keeps the code as coarse as possible; a phone
  // screen isn't going to get scuffed the way a printed label does.
  const res = await writeBarcode(url, { format: 'QRCode', ecLevel: 'L', scale: 1, addQuietZones: true });
  if (res.error) throw new Error('Could not make the QR code.');
  // zxing's SVG has a fixed pixel size and no viewBox; give it one so it
  // scales to fill the screen, and keep the modules sharp.
  const svg = res.svg
    .slice(res.svg.indexOf('<svg'))
    .replace(/<svg width="(\d+)" height="(\d+)"/, '<svg viewBox="0 0 $1 $2" shape-rendering="crispEdges"');
  return { url, svg };
}

// Returns { fields } or { error } -- never throws.
export function readOrigamiLink(hash) {
  const raw = (hash || '').replace(/^#/, '');
  if (!raw) return { error: 'empty' };
  try {
    const p = JSON.parse(fromB64Url(raw));
    if (p?.v !== 1 || typeof p.f !== 'object') return { error: 'bad' };
    if (!(p.exp > Date.now())) return { error: 'expired' };
    return { fields: p.f, exp: p.exp };
  } catch {
    return { error: 'bad' };
  }
}
