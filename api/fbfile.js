// api/fbfile.js — same-site relay for My Books files.
//
// Why: this project's storage bucket answers browser cross-origin (CORS) reads of file CONTENTS with HTTP 503, while the very same
// download link opens fine when no Origin header is sent. So the app asks this function (same site, no CORS) to fetch the file for it.
// It only relays a Firebase download link (which already carries its own secret token) for files under users/<uid>/books/ in this
// project's bucket, so it hands out nothing the caller did not already hold.
const BUCKET = 'flash-card-20f3d.firebasestorage.app';
const PREFIX = `/v0/b/${BUCKET}/o/users%2F`;
const MAX_BYTES = 6 * 1024 * 1024;

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  let url;
  try { url = new URL(String(req.query?.u || '')); } catch { return res.status(400).json({ error: 'Bad link' }); }
  if (url.protocol !== 'https:' || url.hostname !== 'firebasestorage.googleapis.com' || url.port) return res.status(400).json({ error: 'Not a Firebase Storage link' });
  if (!url.pathname.startsWith(PREFIX) || !url.pathname.includes('%2Fbooks%2F')) return res.status(400).json({ error: 'Not a My Books file' });
  if (!url.searchParams.get('token')) return res.status(400).json({ error: 'Missing access token' });
  url.searchParams.set('alt', 'media');
  try {
    const up = await fetch(url.toString());
    if (!up.ok) return res.status(up.status === 404 ? 404 : 502).json({ error: `Storage answered ${up.status}` });
    const buf = Buffer.from(await up.arrayBuffer());
    if (buf.length > MAX_BYTES) return res.status(413).json({ error: 'File too large' });
    const type = up.headers.get('content-type') || 'application/octet-stream';
    res.setHeader('Content-Type', type);
    // page pictures never change once saved; the library / notes JSON does
    res.setHeader('Cache-Control', type.startsWith('image/') ? 'private, max-age=31536000, immutable' : 'no-store');
    return res.status(200).send(buf);
  } catch (e) {
    return res.status(502).json({ error: 'Could not reach storage' });
  }
}
