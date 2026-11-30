// Resolve Precor machine QR codes (e.g. https://www.precor.com/vsl621) to the machine's name.
// Precor links each code to a Wistia video; we read only the video's title, which is the machine name.
//
// Safety rules, because the input comes from a QR code anyone could print:
// - We never fetch the scanned URL. We only pull a short machine code out of it, and only when the host is Precor's.
// - Every request goes to a fixed host we choose (precor.co, fast.wistia.com), never one taken from the QR or a response.
// - Redirects are not followed. The Location header must match an exact Wistia media URL pattern.
// - Timeouts and size caps on every response, and only plain text fields are kept.

import { trimSlashes } from './validation.js';

const QR_HOSTS = new Set(['precor.com', 'www.precor.com', 'precor.co', 'www.precor.co']);
// Three letters and two to four digits: most lines use three or four (VSL602, RMS0302), plate-loaded ones two (VPL03).
const CODE_RE = /^[a-z]{3}\d{2,4}$/;
const MEDIA_RE = /^https:\/\/precor(?:-\d+)?\.wistia\.com\/medias\/([a-z0-9]{10})$/;
const TIMEOUT_MS = 5000;
const MAX_BYTES = 64 * 1024;

export function precorCodeFromQr(value) {
  const raw = String(value ?? '').trim().toLowerCase();
  if (CODE_RE.test(raw)) return raw; // typed by hand, e.g. "VSL621"
  let url;
  try {
    url = new URL(/^https?:\/\//.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  if (!QR_HOSTS.has(url.hostname) || url.search || url.hash || url.username || url.port) return null;
  const code = trimSlashes(url.pathname, { start: true });
  return CODE_RE.test(code) ? code : null;
}

async function readCapped(res) {
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BYTES) { await reader.cancel(); throw new Error('Response too large'); }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function cleanTitle(title) {
  return String(title ?? '')
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/ video$/i, '') // after collapsing spaces: /\s+video$/ is quadratic on long runs of whitespace
    .replace(/^[a-z]{2,4} ?\d{3,5} /i, '') // some titles lead with a model number: "DPL0541 Incline Press", "DPL 0616 Calf Raise"
    .slice(0, 80);
}

// Returns { code, name, media_id } or null when Precor has no video for this code.
export async function resolvePrecorCode(code) {
  if (!CODE_RE.test(code)) return null;
  const short = await fetch(`https://precor.co/${code.toUpperCase()}`, {
    redirect: 'manual',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  await short.body?.cancel();
  const mediaId = MEDIA_RE.exec(short.headers.get('location') ?? '')?.[1];
  if (!mediaId) return null; // unknown codes redirect to precor.com's home page

  const oembed = await fetch(
    `https://fast.wistia.com/oembed?url=${encodeURIComponent(`https://precor-3.wistia.com/medias/${mediaId}`)}`,
    { redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS), headers: { Accept: 'application/json' } },
  );
  if (!oembed.ok) return null;
  const name = cleanTitle(JSON.parse(await readCapped(oembed)).title);
  return name ? { code, name, media_id: mediaId } : null;
}
