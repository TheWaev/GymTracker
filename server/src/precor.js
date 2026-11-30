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
// Letters then digits: most lines use three and three or four (VSL602, RMS0302), plate-loaded ones two digits (VPL03).
// A little looser than that, so a new line is looked up rather than turned away.
const CODE_RE = /^[a-z]{2,4}\d{2,5}$/;
const MEDIA_RE = /^https:\/\/precor(?:-\d+)?\.wistia\.com\/medias\/([a-z0-9]{10})$/;
const SHORT_RE = /^https:\/\/precor\.co\/([A-Za-z0-9]{1,16})$/;
const CHANNEL_RE = /^https:\/\/fast\.wistia\.com\/embed\/channel\/([a-z0-9]{10})$/;
const VIDEO_ID_RE = /^[a-z0-9]{10}$/;
const TIMEOUT_MS = 5000;
const MAX_BYTES = 64 * 1024;
const MAX_CHANNEL_BYTES = 512 * 1024;
const MAX_CHANNEL_VIDEOS = 80;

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

async function readCapped(res, maxBytes = MAX_BYTES) {
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maxBytes) { await reader.cancel(); throw new Error('Response too large'); }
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

// Where a page on one of our fixed hosts redirects to, without following it.
async function redirectOf(url) {
  const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
  await res.body?.cancel();
  return res.headers.get('location') ?? '';
}

async function videoTitle(mediaId) {
  const oembed = await fetch(
    `https://fast.wistia.com/oembed?url=${encodeURIComponent(`https://precor-3.wistia.com/medias/${mediaId}`)}`,
    { redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS), headers: { Accept: 'application/json' } },
  );
  if (!oembed.ok) return null;
  return cleanTitle(JSON.parse(await readCapped(oembed)).title) || null;
}

// Returns { code, name, media_id } or null when Precor has no video for this code.
export async function resolvePrecorCode(code) {
  if (!CODE_RE.test(code)) return null;
  // Unknown codes redirect to precor.com's home page.
  const mediaId = MEDIA_RE.exec(await redirectOf(`https://precor.co/${code.toUpperCase()}`))?.[1];
  const name = mediaId && await videoTitle(mediaId);
  return name ? { code, name, media_id: mediaId } : null;
}

// A Wistia channel's name and its videos, grouped by section (on Precor's, a section is a station).
// The page carries them as base64-encoded JSON; only names and video ids are kept.
async function readChannel(id) {
  const res = await fetch(`https://fast.wistia.com/embed/channel/${id}`, { redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) return null;
  const html = await readCapped(res, MAX_CHANNEL_BYTES);
  const start = html.indexOf('atob("');
  const end = start < 0 ? -1 : html.indexOf('")', start + 6);
  if (end < 0) return null;
  let data;
  try {
    data = JSON.parse(decodeURIComponent(Buffer.from(html.slice(start + 6, end), 'base64').toString('utf8')));
  } catch {
    return null;
  }
  const series = Array.isArray(data?.series) ? data.series[0] : null;
  const name = cleanTitle(series?.title).replace(/ instructional videos?$/i, '');
  const stations = [];
  let count = 0;
  for (const section of Array.isArray(series?.sections) ? series.sections : []) {
    const exercises = [];
    for (const episode of Array.isArray(section?.episodes) ? section.episodes : []) {
      const mediaId = String(episode?.hashedId ?? '');
      const title = cleanTitle(episode?.name);
      if (count < MAX_CHANNEL_VIDEOS && VIDEO_ID_RE.test(mediaId) && title) {
        exercises.push({ name: title, media_id: mediaId });
        count++;
      }
    }
    if (exercises.length) stations.push({ name: cleanTitle(section?.name) || name, exercises });
  }
  return name && stations.length ? { id, name, stations } : null;
}

// For codes precor.co doesn't know as they are. Precor's main site sends some of them, but only in the case printed
// on the sticker, to a short link of their own (rms0302 -> precor.co/RMS), which leads to one video or to a channel
// of them (a multi-station). Returns { code, name, media_id }, { code, channel }, or null.
export async function resolvePrecorLink(code) {
  if (!CODE_RE.test(code)) return null;
  for (const path of new Set([code, code.toUpperCase()])) {
    const short = SHORT_RE.exec(await redirectOf(`https://www.precor.com/${path}`))?.[1];
    if (!short) continue;
    const target = await redirectOf(`https://precor.co/${short}`);
    const mediaId = MEDIA_RE.exec(target)?.[1];
    if (mediaId) {
      const name = await videoTitle(mediaId);
      return name ? { code, name, media_id: mediaId } : null;
    }
    const channelId = CHANNEL_RE.exec(target)?.[1];
    const channel = channelId && await readChannel(channelId);
    return channel ? { code, channel } : null;
  }
  return null;
}
