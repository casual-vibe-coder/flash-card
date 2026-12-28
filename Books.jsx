// Books: upload a PDF (or page photos) → readable pages stored in your Firebase Storage → tap any word to look it up.
// Screens: BooksScreen (shelf, upload, status lists, wishlist) and BookReader (page viewer + tap-to-read).
// All cloud access goes through a `store` object so the screens can be previewed/tested without Firebase.
import React, {useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback} from "react";
import {ArrowLeft, Plus, X, BookOpen, Trash2, Check, RefreshCw, ChevronRight, ZoomIn, ZoomOut, Upload, Heart, FileText, Pencil, Highlighter, Eraser, Type, Undo2, Redo2, Hand, ListChecks, ArrowUp, ArrowDown, ChevronsUp, Star, RotateCcw} from "lucide-react";
import {ref as sRef, uploadBytes, uploadString, getDownloadURL, deleteObject} from "firebase/storage";
import {storage, auth} from "./firebase.js";
import {analyzePage, hitTest, cropRect, emptyNotes, normalizeNotes, strokePath, eraseAt, noteId, notesEmpty, PEN_COLORS, HL_COLORS, PEN_SIZES, HL_SIZES, TEXT_SIZES, FONTS, emptyLibrary, normalizeLibrary, addBookWord, removeBookWord, addBook, updateBook, removeBook, booksByShelf, newBookId, STATUSES, STATUS_LABEL, SEGMENTS, LEVELS, rankedInSeg, moveInSeg, toggleFav, mergeRoadmap} from "./books.js";
import {ROADMAP_SEED} from "./roadmap-seed.js";

const lsGet = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
const friendly = e => e?.code === "storage/unauthorized" ? "Firebase refused access to your books folder (storage/unauthorized). Make sure you are signed in to your own account, then tap Retry." : `${e?.message || "Something went wrong"}${e?.code ? " (" + e.code + ")" : ""}`;
const PAGE_WIDTH = 1100; // stored page images are this wide (sharp enough to read vowel marks, small enough to load fast)

const diag = () => `signed in: ${auth?.currentUser ? "yes" : "NO"} · online: ${typeof navigator !== "undefined" && navigator.onLine === false ? "NO" : "yes"}`;
const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(what + " is taking too long. Check your connection and tap Retry.")), ms))]);
// Reading file CONTENTS: this project's bucket answers browser cross-origin reads with HTTP 503 (same-origin and plain navigation work), so the app
// gets the signed download link from the SDK and has its own site's /api/fbfile relay fetch the bytes. Writes and the link lookup are unaffected.
const viaRelay = async link => {
  const r = await fetch("/api/fbfile?u=" + encodeURIComponent(link));
  if (!r.ok) { const e = new Error(`Could not read your file (relay HTTP ${r.status})`); e.code = r.status === 404 ? "storage/object-not-found" : "relay/" + r.status; throw e; }
  return r;
};
const readJson = async r => (await viaRelay(await getDownloadURL(r))).json();

// ─────────────────────────────── cloud store ───────────────────────────────
export function makeBooksStore(uid) {
  const base = `users/${uid}/books`;
  let lib = null; const urlCache = new Map(); const notesCache = new Map();
  const store = {
    async load(force = false) {
      if (lib && !force) return lib;
      try { lib = normalizeLibrary(await withTimeout(readJson(sRef(storage, `${base}/library.json`)), 25000, "Loading your books")); }
      catch (e) {
        if (e?.code === "storage/object-not-found") lib = emptyLibrary();
        else throw e;
      }
      return lib;
    },
    async save(next) {
      lib = next;
      await uploadString(sRef(storage, `${base}/library.json`), JSON.stringify(next), "raw", {contentType: "application/json"});
      return lib;
    },
    cached() { return lib; },
    async patchBook(id, patch) { const cur = await store.load(); return store.save(updateBook(cur, id, patch)); },
    async putPage(id, n, blob) {
      await uploadBytes(sRef(storage, `${base}/${id}/p${n}.jpg`), blob, {contentType: "image/jpeg", cacheControl: "private,max-age=31536000"});
    },
    async pageUrl(id, n) {
      const k = `${id}/${n}`; if (urlCache.has(k)) return urlCache.get(k);
      const p = (async () => { const link = await getDownloadURL(sRef(storage, `${base}/${id}/p${n}.jpg`)); return URL.createObjectURL(await (await viaRelay(link)).blob()); })();
      urlCache.set(k, p); p.catch(() => urlCache.delete(k)); return p;
    },
    async addWord(id, w) { const cur = await store.load(); return store.save(addBookWord(cur, id, w)); },
    async removeWord(id, idx) { const cur = await store.load(); return store.save(removeBookWord(cur, id, idx)); },
    async getNotes(id, n) {
      const k = `${id}/${n}`; if (notesCache.has(k)) return notesCache.get(k);
      let v = emptyNotes();
      try { v = normalizeNotes(await withTimeout(readJson(sRef(storage, `${base}/${id}/n${n}.json`)), 20000, "Loading notes")); }
      catch (e) { if (e?.code !== "storage/object-not-found") throw e; }
      notesCache.set(k, v); return v;
    },
    async putNotes(id, n, notes) {
      notesCache.set(`${id}/${n}`, notes);
      await uploadString(sRef(storage, `${base}/${id}/n${n}.json`), JSON.stringify(notes), "raw", {contentType: "application/json"});
    },
    async removeFiles(id, count) {
      for (let n = 1; n <= count; n++) { try { await deleteObject(sRef(storage, `${base}/${id}/p${n}.jpg`)); } catch {} try { await deleteObject(sRef(storage, `${base}/${id}/n${n}.json`)); } catch {} }
    },
  };
  return store;
}

// ─────────────────────────────── PDF / photos → page images ───────────────────────────────
async function canvasToJpeg(canvas) { return new Promise(r => canvas.toBlob(r, "image/jpeg", 0.82)); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
// retry one page upload a few times (patchy mobile signal); waits for the network to come back if it is offline
// true when a rendered page has almost no ink (a page the PDF reader failed to draw)
function looksBlank(canvas) {
  try { const w = 140, h = Math.max(1, Math.round(canvas.height * w / canvas.width)); const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d", {willReadFrequently: true}); g.drawImage(canvas, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data; let ink = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 200) ink++; return ink / (w * h) < 0.004; } catch { return false; }
}
async function withRetry(fn, shouldStop) {
  let last;
  for (let i = 0; i < 5; i++) {
    if (shouldStop?.()) throw new Error("cancelled");
    if (typeof navigator !== "undefined" && navigator.onLine === false) await new Promise(r => { const h = () => { window.removeEventListener("online", h); r(); }; window.addEventListener("online", h); setTimeout(h, 15000); });
    try { return await fn(); } catch (e) { last = e; if (e?.code === "storage/unauthorized") throw e; await sleep(800 * 2 ** i); }
  }
  throw last;
}
// Renders pages one by one (CPU) while up to `conc` uploads run at once. Progress = the last page with every earlier page done,
// so an interrupted upload can resume exactly there.
async function pump({total, startAt, render, onPage, onProgress, shouldStop, conc = 3}) {
  const done = new Set(); let contiguous = startAt - 1; const inflight = new Set(); let failure = null; let dims = null; let blanks = 0, seen = 0;
  const bump = () => { while (done.has(contiguous + 1)) contiguous++; onProgress?.(contiguous, total); };
  try {
    for (let n = startAt; n <= total; n++) {
      if (failure) break; if (shouldStop?.()) throw new Error("cancelled");
      const r = await render(n); if (!dims) dims = {w: r.w, h: r.h}; seen++; if (r.blank) blanks++;
      const p = withRetry(() => onPage(n, r.blob, r.w, r.h), shouldStop).then(() => { done.add(n); bump(); }, e => { failure = failure || e; }).finally(() => inflight.delete(p));
      inflight.add(p);
      if (inflight.size >= conc) await Promise.race(inflight);
    }
  } catch (e) { failure = failure || e; }
  await Promise.all(inflight);
  if (failure) { failure.uploadedThrough = contiguous; throw failure; }
  return dims && {...dims, blanks, seen};
}
// Reads a PDF (or several photos) and hands each page to `onPage(n, blob, w, h)`; `startAt` skips pages that are already uploaded.
export async function filesToPages(files, {startAt = 1, onTotal, onPage, onProgress, shouldStop}) {
  const list = [...files];
  const pdf = list.find(f => /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name));
  if (pdf) {
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
    const url = URL.createObjectURL(pdf);
    try {
      // wasm decoders: scanned PDFs (fax/JBIG2/JPEG2000 pages) draw blank without them
      const doc = await pdfjs.getDocument({url, wasmUrl: "/pdfjs-wasm/"}).promise; const total = doc.numPages; onTotal?.(total);
      if (startAt > total) throw new Error("This file has fewer pages than the book you started. Pick the same PDF to resume.");
      const dims = await pump({total, startAt, onPage, onProgress, shouldStop, render: async n => {
        const page = await doc.getPage(n); const v1 = page.getViewport({scale: 1}); const scale = Math.min(3, PAGE_WIDTH / v1.width); const vp = page.getViewport({scale});
        const canvas = document.createElement("canvas"); canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
        await page.render({canvasContext: canvas.getContext("2d"), viewport: vp}).promise;
        const blob = await canvasToJpeg(canvas); page.cleanup(); return {blob, w: canvas.width, h: canvas.height, blank: looksBlank(canvas)};
      }});
      return {pageCount: total, pageW: dims?.w || 0, pageH: dims?.h || 0, blanks: dims?.blanks || 0, seen: dims?.seen || 0};
    } finally { URL.revokeObjectURL(url); }
  }
  const imgs = list.filter(f => /^image\//.test(f.type)).sort((a, b) => a.name.localeCompare(b.name, undefined, {numeric: true}));
  if (!imgs.length) throw new Error("Choose a PDF, or photos of the pages.");
  onTotal?.(imgs.length);
  const dims = await pump({total: imgs.length, startAt, onPage, onProgress, shouldStop, render: async n => {
    const bmp = await createImageBitmap(imgs[n - 1]); const scale = PAGE_WIDTH / bmp.width;
    const canvas = document.createElement("canvas"); canvas.width = PAGE_WIDTH; canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d").drawImage(bmp, 0, 0, canvas.width, canvas.height); bmp.close?.();
    return {blob: await canvasToJpeg(canvas), w: canvas.width, h: canvas.height};
  }});
  return {pageCount: imgs.length, pageW: dims?.w || 0, pageH: dims?.h || 0};
}
// keep the phone screen on while a long upload runs (re-acquired if the tab comes back to the front)
async function keepAwake() {
  let lock = null, off = false;
  const get = async () => { try { if (!off && navigator.wakeLock && document.visibilityState === "visible") lock = await navigator.wakeLock.request("screen"); } catch {} };
  const vis = () => { if (document.visibilityState === "visible") get(); };
  document.addEventListener("visibilitychange", vis); await get();
  return () => { off = true; document.removeEventListener("visibilitychange", vis); try { lock?.release(); } catch {} };
}

const BK_CSS = `
.bk-wrap{min-height:100dvh;display:flex;flex-direction:column;background:var(--bg)}
.bk-head{display:flex;align-items:center;gap:10px;padding:14px 16px 8px}
.bk-head h1{font-size:22px;font-weight:700;margin:0;flex:1;letter-spacing:-.01em}
.bk-tabs{display:flex;gap:6px;padding:4px 16px 10px;overflow-x:auto}
.bk-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:14px;padding:6px 16px 90px}
.bk-card{background:var(--surface);border:1.5px solid var(--border);border-radius:var(--r);overflow:hidden;cursor:pointer;display:flex;flex-direction:column;box-shadow:var(--shadow-sm,0 2px 8px rgba(0,0,0,.06));text-align:left;padding:0;color:var(--text)}
.bk-cover{aspect-ratio:3/4;background:var(--surface2);display:flex;align-items:center;justify-content:center;overflow:hidden;position:relative}
.bk-cover img{width:100%;height:100%;object-fit:cover;object-position:top}
.bk-meta{padding:9px 11px 11px;display:flex;flex-direction:column;gap:6px}
.bk-title{font-size:13.5px;font-weight:600;line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.bk-bar{height:5px;border-radius:5px;background:var(--surface2);overflow:hidden}.bk-bar>i{display:block;height:100%;background:var(--accent)}
.bk-empty{padding:44px 24px;text-align:center;color:var(--text2);font-size:14px;line-height:1.7}
.bk-fab{position:fixed;right:18px;bottom:calc(20px + env(safe-area-inset-bottom,0px));z-index:40;display:flex;align-items:center;gap:7px;border:none;border-radius:100px;padding:13px 18px;background:var(--accent);color:#fff;font-weight:600;font-size:14px;box-shadow:0 8px 22px rgba(155,58,12,.35);cursor:pointer}
.bk-reader{position:fixed;inset:0;z-index:60;background:#14110f;display:flex;flex-direction:column;color:#fff}
.bk-rtop,.bk-rbot{display:flex;align-items:center;gap:8px;padding:8px 10px;background:rgba(20,17,15,.96);flex-shrink:0}
.bk-rtop{padding-top:calc(8px + env(safe-area-inset-top,0px))}.bk-rbot{padding-bottom:calc(10px + env(safe-area-inset-bottom,0px));justify-content:center}
.bk-rbtn{border:none;border-radius:100px;background:rgba(255,255,255,.12);color:#fff;min-width:38px;height:38px;padding:0 12px;display:flex;align-items:center;justify-content:center;gap:5px;font-size:13px;font-weight:600;cursor:pointer}
.bk-rbtn:disabled{opacity:.35}
.bk-scroll{flex:1;overflow:auto;-webkit-overflow-scrolling:touch;background:#2a2521;position:relative}
.bk-page{position:relative;margin:0 auto;line-height:0;background:#fff}
.bk-page img{width:100%;height:auto;display:block;user-select:none;-webkit-user-drag:none}
.bk-hl{position:absolute;border-radius:5px;background:rgba(255,196,0,.38);outline:2px solid rgba(255,150,0,.95);pointer-events:none;transition:all .12s}
.bk-rbtn.on{background:#ffb300;color:#000}
.bk-ink{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.bk-draw{position:absolute;inset:0;touch-action:none;cursor:crosshair;z-index:3}
.bk-txt{position:absolute;line-height:1.3;white-space:pre-wrap;word-break:break-word;pointer-events:none;z-index:2;margin:0;padding:0}
.bk-txt.act{pointer-events:auto;cursor:move;outline:1px dashed rgba(0,120,255,.55);z-index:4}
textarea.bk-txt.edit{pointer-events:auto;z-index:5;background:rgba(255,255,255,.75);border:1px dashed #0a84ff;outline:none;resize:none;overflow:hidden;line-height:1.3;border-radius:3px}
.bk-dock{background:rgba(20,17,15,.98);flex-shrink:0;padding:8px 10px 4px;border-top:1px solid rgba(255,255,255,.1)}
.bk-row{display:flex;align-items:center;gap:6px;margin-bottom:6px}
.bk-row.opts{overflow-x:auto;scrollbar-width:none}
.bk-tool{border:none;border-radius:12px;background:rgba(255,255,255,.1);color:#fff;flex:1;min-width:0;height:46px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;font-size:10px;font-weight:600;cursor:pointer;flex-shrink:0}
.bk-tool.on{background:#ffb300;color:#000}.bk-tool.sm{min-width:40px}.bk-tool:disabled{opacity:.3}
.bk-tool.done{flex-direction:row;gap:4px;padding:0 12px;font-size:13px;background:#2e7d32}
.bk-sw{width:30px;height:30px;border-radius:50%;border:2px solid rgba(255,255,255,.35);cursor:pointer;flex-shrink:0;padding:0}.bk-sw.on{border-color:#fff;box-shadow:0 0 0 2px #ffb300}
.bk-font{border:1px solid rgba(255,255,255,.3);background:transparent;color:#fff;border-radius:100px;padding:5px 11px;font-size:13px;cursor:pointer;flex-shrink:0}.bk-font.on{background:#fff;color:#000}
.bk-sz{width:34px;height:34px;border-radius:50%;border:none;background:rgba(255,255,255,.1);display:flex;align-items:center;justify-content:center;cursor:pointer;flex-shrink:0}.bk-sz.on{background:#ffb300}
.bk-sz i{display:block;border-radius:50%;background:#fff}.bk-sz.on i{background:#000}
.bk-save{font-size:11px;color:rgba(255,255,255,.55);text-align:center;padding-bottom:2px}
.bk-scroll{touch-action:pan-x pan-y}
.bk-badge{position:absolute;top:-3px;right:-3px;min-width:17px;height:17px;border-radius:9px;background:#ffb300;color:#000;font-size:10px;font-weight:700;display:flex;align-items:center;justify-content:center;padding:0 4px}
.bk-sheet-bg{position:absolute;inset:0;z-index:70;background:rgba(0,0,0,.55);display:flex;align-items:flex-end;justify-content:center}
.bk-sheet{background:#fbf8f3;color:#111;width:100%;max-width:560px;max-height:72%;border-radius:20px 20px 0 0;padding:14px 14px calc(14px + env(safe-area-inset-bottom,0px));display:flex;flex-direction:column}
.bk-sheet .bk-rbtn{background:rgba(0,0,0,.08);color:#111}
.bk-wlist{overflow:auto;display:flex;flex-direction:column;gap:6px}
.bk-wrow{display:flex;align-items:center;gap:8px;background:#fff;border:1px solid #e7e0d6;border-radius:12px;padding:6px 8px}
.bk-wmain{flex:1;min-width:0;border:none;background:none;text-align:left;cursor:pointer;display:flex;flex-direction:column;gap:2px;padding:4px;color:#111}
.bk-war{font-size:22px;line-height:1.5;font-family:"Geeza Pro","Noto Naskh Arabic","Traditional Arabic",serif;text-align:right}
.bk-wen{font-size:12.5px;color:#777;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bk-wpg{font-size:12px;font-weight:700;color:#c4501a;background:#fbe9df;border-radius:100px;padding:3px 9px;flex-shrink:0}
.bk-wx{border:none;background:none;color:#aaa;cursor:pointer;padding:6px;flex-shrink:0}
.bk-toast{position:absolute;left:50%;bottom:18px;transform:translateX(-50%);background:rgba(0,0,0,.82);color:#fff;font-size:13px;padding:9px 14px;border-radius:100px;pointer-events:none;line-height:1.3;max-width:88%;text-align:center}
`;

// ─────────────────────────────── shelf ───────────────────────────────
function Cover({store, book}) {
  const [url, setUrl] = useState(null);
  useEffect(() => { let off = false; if ((book.pageCount && !book.uploading) || book.uploaded > 0) store.pageUrl(book.id, 1).then(u => { if (!off) setUrl(u); }).catch(() => {}); return () => { off = true; }; }, [book.id, book.pageCount, book.uploading, book.uploaded > 0]);
  return <div className="bk-cover">{url ? <img src={url} alt="" loading="lazy"/> : <BookOpen size={30} color="var(--text3)"/>}</div>;
}

export function BooksScreen({store, onBack, onOpen}) {
  const [lib, setLib] = useState(null);
  const [err, setErr] = useState("");
  const [shelf, setShelf] = useState("all");
  const [sheet, setSheet] = useState(null);      // {files,title,status,wishId?} while choosing/uploading
  const [prog, setProg] = useState(null);        // {done,total,title}
  const [wish, setWish] = useState(null);        // wishlist form
  const [confirmDel, setConfirmDel] = useState(null);
  const [edit, setEdit] = useState(null);        // book being edited from the roadmap
  const landed = useRef(false);
  const fileRef = useRef(null); const stopRef = useRef(false);
  const [tries, setTries] = useState(0); const [slow, setSlow] = useState(false);
  useEffect(() => { let off = false; setErr(""); setSlow(false); const t = setTimeout(() => { if (!off) setSlow(true); }, 7000);
    store.load(tries > 0).then(l => { if (!off) setLib(l); }).catch(e => { if (!off) setErr(friendly(e)); }).finally(() => clearTimeout(t)); return () => { off = true; clearTimeout(t); }; }, [store, tries]);
  useEffect(() => { if (lib && !landed.current) { landed.current = true; setShelf("roadmap"); } }, [lib]);
  const commit = async next => { setLib(next); try { await store.save(next); } catch (e) { setErr(friendly(e)); } };

  const pick = files => { if (!files?.length) return; const f = files[0]; setSheet({files: [...files], title: (f.name || "Book").replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim() || "Book", status: "toread"}); };
  // Uploads a book (new, or resuming one that stopped). Progress is saved as it goes, so a stopped upload is never lost.
  const runUpload = async ({files, id, title, status, wishId, resume}) => {
    stopRef.current = false; setErr("");
    if (!lib) { setErr("Your library has not loaded yet. Check your connection and reopen My Books."); return; }
    const f0 = files[0]; const old = resume ? lib.books.find(b => b.id === id) : null;
    if (resume && f0 && old?.srcSize && /pdf/i.test(f0.type + f0.name) && f0.size !== old.srcSize) { setErr(`That is a different file from the one you started (“${old.srcName}”). Pick the same PDF to resume.`); return; }
    let cur = resume ? lib : addBook(lib, {id, title, status, uploading: true, uploaded: 0, srcName: f0.name, srcSize: f0.size});
    let saving = null, latest = null;
    const persist = next => { cur = next; latest = next; setLib(next); if (saving) return; saving = (async () => { while (latest) { const x = latest; latest = null; try { await store.save(x); } catch {} } })().finally(() => { saving = null; }); };
    persist(cur); while (saving) await saving;
    const startAt = (old?.uploaded || 0) + 1; let gotTotal = old?.pageCount || 0;
    setProg({id, done: startAt - 1, total: gotTotal, title: old?.title || title});
    const release = await keepAwake(); let lastDone = startAt - 1;
    try {
      const info = await filesToPages(files, {startAt, shouldStop: () => stopRef.current,
        onTotal: t => { gotTotal = t; persist(updateBook(cur, id, {pageCount: t})); setProg(p => p && {...p, total: t}); },
        onPage: (n, blob) => store.putPage(id, n, blob),
        onProgress: (d, t) => { lastDone = d; setProg(p => p && {...p, done: d, total: t}); persist(updateBook(cur, id, {uploaded: d})); }});
      const {blanks, seen, ...fields} = info; persist(updateBook(cur, id, {...fields, uploading: false, uploaded: info.pageCount}));
      if (seen >= 3 && blanks / seen > 0.6) setErr(`Heads up: ${blanks} of ${seen} pages came out blank, so this PDF uses something the reader cannot draw. Delete this book and try photos or screenshots of the pages instead.`); if (wishId) persist(removeBook(cur, wishId));
    } catch (e) {
      const through = Math.max(lastDone, e?.uploadedThrough || 0);
      if (through > 0) { persist(updateBook(cur, id, {uploaded: through})); setErr(e?.message === "cancelled" ? "" : `Upload paused at page ${through}${gotTotal ? " of " + gotTotal : ""}. ${friendly(e)} Your book is on the shelf: tap Resume to continue.`); }
      else { persist(removeBook(cur, id)); if (e?.message !== "cancelled") setErr(friendly(e)); }
    } finally { release(); while (saving) await saving; setProg(null); }
  };
  const startUpload = async () => { const s = sheet; if (!s) return; setSheet(null); await runUpload({files: s.files, id: newBookId(), title: s.title.trim() || "Book", status: s.status, wishId: s.wishId}); };
  const del = async b => { setConfirmDel(null); const next = removeBook(lib, b.id); await commit(next); if (b.kind !== "wish") store.removeFiles(b.id, b.pageCount); };
  const cycle = b => { const i = STATUSES.indexOf(b.status); commit(updateBook(lib, b.id, {status: STATUSES[(i + 1) % STATUSES.length]})); };
  const saveWish = async () => { if (!wish?.title.trim()) return; const next = addBook(lib, {id: newBookId(), kind: "wish", title: wish.title.trim(), author: wish.author, note: wish.note}); setWish(null); await commit(next); };

  const statusLabel = b => b.status === "toread" && b.kind === "wish" ? "Wishlist" : STATUS_LABEL[b.status];
  const hasFile = b => b.kind !== "wish" && (b.uploaded > 0 || !b.uploading);
  const addList = async () => { const r = mergeRoadmap(lib, ROADMAP_SEED); await commit(r.lib); setErr(""); };
  const saveEdit = async () => { const e = edit; if (!e?.title.trim()) return; const {id, title, author, seg, level, status, where, link, note} = e; const old = lib.books.find(b => b.id === id); const patch = {title: title.trim(), author, level, status, where, link, note}; if (seg !== old.seg) { patch.seg = seg; patch.rank = 1e6; } setEdit(null); await commit(updateBook(lib, id, patch)); };
  const tabs = [["roadmap", "Roadmap"], ["all", "All"], ...STATUSES.map(s => [s, STATUS_LABEL[s]]), ["wishlist", "Wishlist"]];
  const shown = !lib ? [] : shelf === "all" ? lib.books.filter(b => b.kind !== "wish") : booksByShelf(lib, shelf);
  const count = k => !lib ? 0 : k === "roadmap" ? lib.books.filter(b => b.seg).length : k === "all" ? lib.books.filter(b => b.kind !== "wish").length : booksByShelf(lib, k).length;
  if (!lib) return (
    <div className="bk-wrap"><style>{BK_CSS}</style>
      <div className="bk-head"><button className="btn btn-ghost" onClick={onBack} aria-label="Back" style={{width:36,height:36}}><ArrowLeft size={16}/></button><h1>My Books</h1></div>
      <div style={{flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14, padding: "0 28px 80px", textAlign: "center"}}>
        {err ? <>
          <div style={{fontSize: 34}}>📚</div>
          <div style={{fontWeight: 700, fontSize: 17}}>Couldn't open your books</div>
          <div role="alert" style={{fontSize: 13, color: "var(--weak)", background: "var(--weak-bg)", padding: "10px 14px", borderRadius: "var(--rs)", lineHeight: 1.5, wordBreak: "break-word", maxWidth: 340}}>{err}</div>
          <div style={{fontSize: 11.5, color: "var(--text3)"}}>{diag()}</div>
          <button className="btn btn-primary" style={{padding: "12px 28px", borderRadius: 100, fontSize: 14}} onClick={() => setTries(t => t + 1)}><RefreshCw size={14}/> Retry</button>
        </> : <>
          <RefreshCw size={30} className="spin" color="var(--accent)"/>
          <div style={{fontWeight: 700, fontSize: 17}}>Opening your books…</div>
          <div style={{fontSize: 13, color: "var(--text2)", lineHeight: 1.5}}>{slow ? "Still working. This is taking longer than usual, so check your connection." : "Getting your library from your account."}</div>
        </>}
      </div>
    </div>);
  return (
    <div className="bk-wrap"><style>{BK_CSS}</style>
      <div className="bk-head">
        <button className="btn btn-ghost" onClick={onBack} aria-label="Back" style={{width:36,height:36}}><ArrowLeft size={16}/></button>
        <h1>My Books</h1>
      </div>
      <div className="bk-tabs">{tabs.map(([k, l]) => <button key={k} className="chip" onClick={() => setShelf(k)} style={shelf === k ? {background: "var(--accent)", color: "#fff", borderColor: "var(--accent)"} : {}}>{l}{lib ? ` · ${count(k)}` : ""}</button>)}</div>
      {err && <div role="alert" style={{margin: "0 16px 8px", padding: "9px 12px", borderRadius: "var(--rs)", background: "var(--weak-bg)", color: "var(--weak)", fontSize: 13}}>{err}</div>}
      {!lib && !err ? <div style={{display: "flex", justifyContent: "center", padding: 40}}><RefreshCw size={20} className="spin" color="var(--accent)"/></div>
        : shelf === "roadmap" ? (
          <div style={{padding: "4px 16px 90px"}}>
            {!lib.books.some(b => b.seg) && <div style={{background: "var(--surface)", border: "1.5px solid var(--border)", borderRadius: "var(--r)", padding: 16, marginBottom: 12, textAlign: "center"}}>
              <div style={{fontWeight: 700, marginBottom: 6}}>Your reading roadmap</div>
              <div style={{fontSize: 13, color: "var(--text2)", lineHeight: 1.5, marginBottom: 12}}>Every book on your list, sorted by type and level, with you choosing the order. Books you don't have a file for stay as notes you can update.</div>
              <button className="btn btn-primary" style={{padding: "11px 22px", borderRadius: 100, fontSize: 14}} onClick={addList}>Add my {ROADMAP_SEED.length} books</button></div>}
            {lib.books.some(b => b.seg) && (() => { const next = SEGMENTS.map(([k, l]) => [l, rankedInSeg(lib, k).find(b => b.status !== "done")]).filter(x => x[1]); return next.length ? <div style={{background: "var(--accent-bg, var(--surface2))", borderRadius: "var(--r)", padding: "10px 12px", marginBottom: 14}}>
              <div style={{fontSize: 11.5, fontWeight: 700, letterSpacing: .5, color: "var(--text3)", textTransform: "uppercase", marginBottom: 6}}>Next up</div>
              {next.map(([l, b]) => <div key={b.id} style={{fontSize: 13, padding: "2px 0"}}><b style={{color: "var(--accent)"}}>{l}</b> · {b.title}{b.status === "reading" ? " (reading)" : ""}</div>)}</div> : null; })()}
            {SEGMENTS.map(([k, l]) => { const list = rankedInSeg(lib, k); if (!list.length) return null; const dn = list.filter(b => b.status === "done").length;
              return <div key={k} style={{marginBottom: 16}}>
                <div style={{display: "flex", alignItems: "baseline", gap: 8, margin: "4px 2px 6px"}}><div style={{fontWeight: 700, fontSize: 15}}>{l}</div><div style={{fontSize: 12, color: "var(--text3)"}}>{dn} of {list.length} done</div></div>
                {list.map((b, i) => (
                  <div key={b.id} style={{display: "flex", gap: 8, alignItems: "center", background: "var(--surface)", border: "1.5px solid " + (b.status === "reading" ? "var(--accent)" : "var(--border)"), borderRadius: "var(--rs)", padding: "9px 10px", marginBottom: 6, opacity: b.status === "done" ? .6 : 1}}>
                    <div style={{width: 22, textAlign: "center", fontWeight: 700, color: "var(--text3)", fontSize: 13}}>{i + 1}</div>
                    <div style={{flex: 1, minWidth: 0, cursor: "pointer"}} onClick={() => hasFile(b) ? onOpen(b.id) : setEdit({...b})}>
                      <div style={{fontWeight: 600, fontSize: 13.5, lineHeight: 1.3}}>{b.title}</div>
                      <div style={{display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginTop: 3}}>
                        {b.level && <span style={{fontSize: 10.5, fontWeight: 700, padding: "1px 7px", borderRadius: 100, background: "var(--surface2)", color: "var(--text2)"}}>{b.level}</span>}
                        <button className="chip" style={{minHeight: 22, padding: "1px 9px", fontSize: 11}} onClick={e => { e.stopPropagation(); commit(updateBook(lib, b.id, {status: STATUSES[(STATUSES.indexOf(b.status) + 1) % STATUSES.length]})); }}>{statusLabel(b)}</button>
                        {hasFile(b) && b.pageCount > 0 && <span style={{fontSize: 11, color: "var(--text3)"}}>p.{b.lastPage}/{b.pageCount}</span>}
                        {!hasFile(b) && <span style={{fontSize: 11, color: "var(--text3)"}}>no file yet</span>}
                      </div>
                      {b.where && <div style={{fontSize: 12, color: "var(--text2)", marginTop: 3}}>📍 {b.where}</div>}
                    </div>
                    <div style={{display: "flex", flexDirection: "column", gap: 2}}>
                      <button className="btn btn-ghost" aria-label="Read this next" disabled={i === 0} onClick={() => commit(moveInSeg(lib, b.id, "top"))} style={{width: 28, height: 24, opacity: i === 0 ? .25 : 1}}><ChevronsUp size={14}/></button>
                      <button className="btn btn-ghost" aria-label="Move up" disabled={i === 0} onClick={() => commit(moveInSeg(lib, b.id, -1))} style={{width: 28, height: 24, opacity: i === 0 ? .25 : 1}}><ArrowUp size={14}/></button>
                      <button className="btn btn-ghost" aria-label="Move down" disabled={i === list.length - 1} onClick={() => commit(moveInSeg(lib, b.id, 1))} style={{width: 28, height: 24, opacity: i === list.length - 1 ? .25 : 1}}><ArrowDown size={14}/></button>
                    </div>
                    <button className="btn btn-ghost" aria-label="Edit" onClick={() => setEdit({...b})} style={{width: 30, height: 30}}><Pencil size={14}/></button>
                  </div>))}
              </div>; })}
            {lib.books.some(b => b.seg) && <button className="chip" style={{marginTop: 4}} onClick={addList}>Add any missing books from my list</button>}
          </div>)
        : shelf === "wishlist" ? (
          <div style={{padding: "4px 16px 90px"}}>
            {shown.length === 0 && <div className="bk-empty">Books you want to get, read or find. Add the title, author and where to find it.</div>}
            {shown.map(b => (
              <div key={b.id} style={{background: "var(--surface)", border: "1.5px solid var(--border)", borderRadius: "var(--r)", padding: "12px 14px", marginBottom: 10}}>
                <div style={{display: "flex", gap: 8, alignItems: "flex-start"}}>
                  <Heart size={16} color="var(--accent)" style={{marginTop: 3, flexShrink: 0}}/>
                  <div style={{flex: 1}}><div style={{fontWeight: 600, fontSize: 14.5}}>{b.title}</div>
                    {b.author && <div style={{fontSize: 12.5, color: "var(--text2)"}}>{b.author}</div>}
                    {b.note && <div style={{fontSize: 12.5, color: "var(--text3)", marginTop: 4, whiteSpace: "pre-wrap"}}>{/^https?:\/\//.test(b.note) ? <a href={b.note} target="_blank" rel="noreferrer" style={{color: "var(--accent)"}}>{b.note}</a> : b.note}</div>}</div>
                </div>
                <div style={{display: "flex", gap: 8, marginTop: 10}}>
                  <button className="btn" style={{flex: 1, background: "var(--surface2)", color: "var(--text)", padding: "9px", borderRadius: "var(--rs)", fontSize: 13}} onClick={() => { const f = fileRef.current; f.dataset.wish = b.id; f.click(); }}><Upload size={13}/> I have it, upload</button>
                  {confirmDel === b.id ? <button className="btn" style={{background: "var(--weak)", color: "#fff", padding: "9px 12px", borderRadius: "var(--rs)", fontSize: 13}} onClick={() => del(b)}>Remove?</button>
                    : <button className="btn btn-ghost" aria-label="Remove" onClick={() => setConfirmDel(b.id)} style={{width: 36, height: 36}}><Trash2 size={14}/></button>}
                </div>
              </div>))}
          </div>)
        : shown.length === 0 ? <div className="bk-empty">{shelf === "all" ? <>No books yet.<br/>Tap <b>Add a book</b> and choose a PDF, or photos of the pages. It becomes a book you can tap words in.</> : `Nothing in “${STATUS_LABEL[shelf]}” yet.`}</div>
        : <div className="bk-grid">{shown.map(b => (
            <div key={b.id} className="bk-card" role="button" tabIndex={0} onClick={() => b.uploaded > 0 || !b.uploading ? onOpen(b.id) : null} onKeyDown={e => { if (e.key === "Enter" && (b.uploaded > 0 || !b.uploading)) onOpen(b.id); }}>
              <Cover store={store} book={b}/>
              <div className="bk-meta">
                <div className="bk-title">{b.title}</div>
                {b.uploading && <><div className="bk-bar"><i style={{width: `${b.pageCount ? Math.round((b.uploaded / b.pageCount) * 100) : 3}%`}}/></div>
                  {prog?.id === b.id ? <div style={{fontSize: 11.5, color: "var(--text3)"}}>Uploading… page {prog.done}{prog.total ? " of " + prog.total : ""}</div>
                    : <><div style={{fontSize: 11.5, color: "var(--weak)", fontWeight: 600}}>Paused · {b.uploaded || 0}{b.pageCount ? " of " + b.pageCount : ""} pages saved</div>
                      <button className="chip" style={{minHeight: 28, padding: "3px 12px", fontSize: 12, background: "var(--accent)", color: "#fff", borderColor: "var(--accent)", alignSelf: "flex-start"}} onClick={e => { e.stopPropagation(); const f = fileRef.current; f.dataset.resume = b.id; f.click(); }}><Upload size={12}/> Resume</button></>}</>}
                {b.pageCount > 0 && !b.uploading && <><div className="bk-bar"><i style={{width: `${Math.min(100, Math.round((b.lastPage / b.pageCount) * 100))}%`}}/></div><div style={{fontSize: 11.5, color: "var(--text3)"}}>page {b.lastPage} of {b.pageCount}</div></>}
                {(b.favs || []).length > 0 && !b.uploading && <div style={{display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center"}}>
                  <Star size={12} fill="#f5b50a" color="#f5b50a"/>
                  {b.favs.slice(0, 5).map(p => <button key={p} className="chip" title={"Open at page " + p} style={{minHeight: 24, padding: "2px 8px", fontSize: 11.5}} onClick={async e => { e.stopPropagation(); await commit(updateBook(lib, b.id, {lastPage: p})); onOpen(b.id); }}>p.{p}</button>)}
                  {b.favs.length > 5 && <span style={{fontSize: 11, color: "var(--text3)"}}>+{b.favs.length - 5}</span>}
                </div>}
                <div style={{display: "flex", gap: 6, alignItems: "center"}}>
                  <button className="chip" style={{minHeight: 26, padding: "3px 10px", fontSize: 11.5}} onClick={e => { e.stopPropagation(); cycle(b); }} title="Tap to change">{STATUS_LABEL[b.status]}</button>
                  <span style={{flex: 1}}/>
                  {confirmDel === b.id ? <button className="chip" style={{minHeight: 26, padding: "3px 10px", fontSize: 11.5, background: "var(--weak)", color: "#fff", borderColor: "var(--weak)"}} onClick={e => { e.stopPropagation(); del(b); }}>Delete?</button>
                    : <button className="btn btn-ghost" aria-label="Delete book" onClick={e => { e.stopPropagation(); setConfirmDel(b.id); }} style={{width: 28, height: 28}}><Trash2 size={12}/></button>}
                </div>
              </div>
            </div>))}</div>}
      <input ref={fileRef} type="file" accept=".pdf,application/pdf,image/*" multiple hidden onChange={e => { const f = e.target.files; const wid = e.target.dataset.wish; const rid = e.target.dataset.resume; e.target.dataset.wish = ""; e.target.dataset.resume = ""; if (f?.length && rid) { runUpload({files: [...f], id: rid, resume: true}); e.target.value = ""; return; } if (f?.length) { pick(f); if (wid) setSheet(s => s && {...s, wishId: wid, title: lib.books.find(b => b.id === wid)?.title || s.title}); } e.target.value = ""; }}/>
      {shelf === "wishlist" || shelf === "roadmap"
        ? <button className="bk-fab" onClick={() => setWish({title: "", author: "", note: ""})}><Plus size={16}/> Add to wishlist</button>
        : <button className="bk-fab" onClick={() => fileRef.current?.click()}><Plus size={16}/> Add a book</button>}
      {sheet && (
        <div className="overlay" onClick={e => { if (e.target === e.currentTarget) setSheet(null); }}><div className="drawer" style={{display: "flex", flexDirection: "column", gap: 12}}>
          <div style={{fontWeight: 700, fontSize: 17}}>Add a book</div>
          <div style={{fontSize: 12.5, color: "var(--text3)", display: "flex", gap: 6, alignItems: "center"}}><FileText size={13}/> {sheet.files.length === 1 ? sheet.files[0].name : `${sheet.files.length} photos`}</div>
          <input className="input" value={sheet.title} onChange={e => setSheet({...sheet, title: e.target.value})} placeholder="Title"/>
          <div className="seg">{STATUSES.map(s => <button key={s} className={`seg-opt${sheet.status === s ? " on" : ""}`} onClick={() => setSheet({...sheet, status: s})}>{STATUS_LABEL[s]}</button>)}</div>
          <div style={{fontSize: 12, color: "var(--text3)", lineHeight: 1.55}}>Each page is saved as a picture in your own account, so it works on your phone and computer. A long book takes a few minutes: I keep your screen awake while it uploads. If it ever stops, the book stays on your shelf and you can tap Resume. This uses no AI credits.</div>
          <button className="btn btn-primary" style={{padding: 13, borderRadius: "var(--rs)", fontSize: 14}} onClick={startUpload}>Add book</button>
        </div></div>)}
      {edit && (
        <div className="overlay" onClick={e => { if (e.target === e.currentTarget) setEdit(null); }}><div className="drawer" style={{display: "flex", flexDirection: "column", gap: 10, maxHeight: "88vh", overflowY: "auto"}}>
          <div style={{fontWeight: 700, fontSize: 17}}>{edit.title || "Book"}</div>
          <input className="input" placeholder="Title" value={edit.title} onChange={e => setEdit({...edit, title: e.target.value})}/>
          <input className="input" placeholder="Author" value={edit.author} onChange={e => setEdit({...edit, author: e.target.value})}/>
          <div style={{fontSize: 11.5, color: "var(--text3)"}}>Type</div>
          <div style={{display: "flex", flexWrap: "wrap", gap: 6}}>{SEGMENTS.map(([k, l]) => <button key={k} className="chip" onClick={() => setEdit({...edit, seg: k})} style={edit.seg === k ? {background: "var(--accent)", color: "#fff", borderColor: "var(--accent)"} : {}}>{l}</button>)}</div>
          <div style={{fontSize: 11.5, color: "var(--text3)"}}>Level</div>
          <div style={{display: "flex", flexWrap: "wrap", gap: 6}}>{LEVELS.map(v => <button key={v} className="chip" onClick={() => setEdit({...edit, level: v})} style={edit.level === v ? {background: "var(--accent)", color: "#fff", borderColor: "var(--accent)"} : {}}>{v}</button>)}</div>
          <div className="seg">{STATUSES.map(st => <button key={st} className={`seg-opt${edit.status === st ? " on" : ""}`} onClick={() => setEdit({...edit, status: st})}>{st === "toread" && edit.kind === "wish" ? "Wishlist" : STATUS_LABEL[st]}</button>)}</div>
          <input className="input" placeholder="Where I am (page, chapter, lesson)" value={edit.where} onChange={e => setEdit({...edit, where: e.target.value})}/>
          <input className="input" placeholder="Link: where to get it" value={edit.link} onChange={e => setEdit({...edit, link: e.target.value})}/>
          <textarea className="input" rows={2} placeholder="Notes" value={edit.note} onChange={e => setEdit({...edit, note: e.target.value})} style={{resize: "vertical"}}/>
          {edit.why && <div style={{fontSize: 12, color: "var(--text3)", lineHeight: 1.5}}>Why it's here: {edit.why}</div>}
          {edit.link && /^https?:\/\//.test(edit.link) && <a href={edit.link} target="_blank" rel="noreferrer" style={{fontSize: 13, color: "var(--accent)", wordBreak: "break-all"}}>Open link</a>}
          <button className="btn btn-primary" style={{padding: 13, borderRadius: "var(--rs)", fontSize: 14}} onClick={saveEdit}>Save</button>
          <div style={{display: "flex", gap: 8}}>
            {edit.kind === "wish" && <button className="btn" style={{flex: 1, background: "var(--surface2)", color: "var(--text)", padding: 10, borderRadius: "var(--rs)", fontSize: 13}} onClick={() => { const f = fileRef.current; f.dataset.wish = edit.id; setEdit(null); f.click(); }}><Upload size={13}/> I have it, upload</button>}
            {edit.kind !== "wish" && <button className="btn" style={{flex: 1, background: "var(--surface2)", color: "var(--text)", padding: 10, borderRadius: "var(--rs)", fontSize: 13}} onClick={async () => { const id = edit.id; setEdit(null); await commit(updateBook(lib, id, {lastPage: 1})); }}><RotateCcw size={13}/> Start over</button>}
          </div>
        </div></div>)}
      {wish && (
        <div className="overlay" onClick={e => { if (e.target === e.currentTarget) setWish(null); }}><div className="drawer" style={{display: "flex", flexDirection: "column", gap: 10}}>
          <div style={{fontWeight: 700, fontSize: 17}}>Add to wishlist</div>
          <input className="input" autoFocus placeholder="Title" value={wish.title} onChange={e => setWish({...wish, title: e.target.value})}/>
          <input className="input" placeholder="Author (optional)" value={wish.author} onChange={e => setWish({...wish, author: e.target.value})}/>
          <input className="input" placeholder="Link or note: where to get it (optional)" value={wish.note} onChange={e => setWish({...wish, note: e.target.value})}/>
          <button className="btn btn-primary" disabled={!wish.title.trim()} style={{padding: 13, borderRadius: "var(--rs)", fontSize: 14}} onClick={saveWish}>Save</button>
        </div></div>)}
      {prog && (
        <div className="overlay" style={{alignItems: "center"}}><div className="drawer" style={{borderRadius: 22, maxWidth: 360, textAlign: "center", display: "flex", flexDirection: "column", gap: 12}}>
          <RefreshCw size={22} className="spin" color="var(--accent)" style={{margin: "0 auto"}}/>
          <div style={{fontWeight: 600}}>Uploading “{prog.title}”</div>
          <div className="bk-bar"><i style={{width: `${prog.total ? Math.round((prog.done / prog.total) * 100) : 4}%`}}/></div>
          <div style={{fontSize: 13, color: "var(--text2)"}}>{prog.total ? `Page ${prog.done} of ${prog.total} · ${Math.round((prog.done / prog.total) * 100)}%` : "Opening the file…"}</div><div style={{fontSize: 11.5, color: "var(--text3)"}}>Screen stays on. Cancel keeps what is saved so far.</div>
          <button className="btn" style={{background: "var(--surface2)", color: "var(--text2)", padding: 10, borderRadius: "var(--rs)"}} onClick={() => { stopRef.current = true; }}>Pause</button>
        </div></div>)}
    </div>
  );
}

// ─────────────────────────────── reader ───────────────────────────────
// readWord({image}) → Promise<{word,line}> asks the AI which word is under the red box.
// renderWordPopup({word,line},close) → the app's normal word pop-up.
export function BookReader({store, book, onBack, readWord, renderWordPopup, onDictionary, deckName}) {
  const [page, setPage] = useState(Math.min(Math.max(1, book.lastPage || 1), book.pageCount || 1));
  const [url, setUrl] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [lines, setLines] = useState(null);
  const [hl, setHl] = useState(null);         // highlighted word box in page pixels
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [popup, setPopup] = useState(null);
  const [jump, setJump] = useState(null);
  const [words, setWords] = useState(book.words || []);   // words saved from this book
  const [showWords, setShowWords] = useState(false);
  const [favs, setFavs] = useState(book.favs || []);      // favourite pages
  const [showFavs, setShowFavs] = useState(false);
  const tapT = useRef(null); const lastTap = useRef({t: 0, x: 0, y: 0}); const pinch = useRef(null); const rptrs = useRef(new Map()); const scrollRef = useRef(null); const anchor = useRef(null);
  // annotation
  const [mark, setMark] = useState(false);
  const [tool, setTool] = useState(() => lsGet("bk.tool", "pen"));
  const [penC, setPenC] = useState(() => lsGet("bk.penC", PEN_COLORS[1]));
  const [hlC, setHlC] = useState(() => lsGet("bk.hlC", HL_COLORS[0]));
  const [sizeI, setSizeI] = useState(() => +lsGet("bk.sizeI", 1));
  const [font, setFont] = useState(() => lsGet("bk.font", "sans"));
  const [notes, setNotesState] = useState(emptyNotes());
  const [live, setLiveState] = useState(null);       // stroke being drawn
  const liveRef = useRef(null); const setLive = v => { liveRef.current = v; setLiveState(v); };
  const [editing, setEditing] = useState(null); // text note being typed
  const [saveSt, setSaveSt] = useState("");
  const [undoN, setUndoN] = useState(0); const [redoN, setRedoN] = useState(0);
  const notesRef = useRef(notes); const notesPage = useRef(0); const dirty = useRef(false); const hist = useRef({u: [], r: []}); const noteT = useRef(null);
  const ptrs = useRef(new Map()); const gest = useRef(null); const pageEl = useRef(null); const [pw, setPw] = useState(600);
  const imgRef = useRef(null); const cache = useRef(new Map()); const down = useRef(null); const saveT = useRef(null); const msgT = useRef(null);
  const total = book.uploading ? Math.max(1, book.uploaded || 1) : (book.pageCount || 1);
  const flash = m => { setMsg(m); clearTimeout(msgT.current); msgT.current = setTimeout(() => setMsg(""), 2600); };

  useEffect(() => { let off = false; setUrl(null); setLines(null); setHl(null);
    store.pageUrl(book.id, page).then(u => { if (!off) setUrl(u); }).catch(() => flash("Could not load this page"));
    if (page < total) store.pageUrl(book.id, page + 1).then(u => { const i = new Image(); i.src = u; }).catch(() => {});
    clearTimeout(saveT.current); saveT.current = setTimeout(() => store.patchBook(book.id, {lastPage: page}).catch(() => {}), 1200);
    return () => { off = true; }; }, [page]);
  useEffect(() => () => clearTimeout(saveT.current), []);
  const setNotes = n => { notesRef.current = n; setNotesState(n); };
  const flushNotes = async () => {
    clearTimeout(noteT.current); if (!dirty.current || !notesPage.current) return; dirty.current = false;
    const n = notesPage.current, data = notesRef.current; setSaveSt("saving");
    try { await store.putNotes(book.id, n, data); setSaveSt("saved"); setTimeout(() => setSaveSt(x => x === "saved" ? "" : x), 1600); }
    catch (e) { dirty.current = true; setSaveSt("error"); flash(friendly(e)); }
  };
  const changed = n => { setNotes(n); dirty.current = true; setSaveSt("saving"); clearTimeout(noteT.current); noteT.current = setTimeout(flushNotes, 700); };
  const commit = n => { hist.current.u.push(notesRef.current); if (hist.current.u.length > 60) hist.current.u.shift(); hist.current.r = []; setUndoN(hist.current.u.length); setRedoN(0); changed(n); };
  const undo = () => { const h = hist.current; if (!h.u.length) return; h.r.push(notesRef.current); changed(h.u.pop()); setUndoN(h.u.length); setRedoN(h.r.length); };
  const redo = () => { const h = hist.current; if (!h.r.length) return; h.u.push(notesRef.current); changed(h.r.pop()); setUndoN(h.u.length); setRedoN(h.r.length); };
  useEffect(() => { let off = false; flushNotes(); notesPage.current = 0; setNotes(emptyNotes()); hist.current = {u: [], r: []}; setUndoN(0); setRedoN(0); setEditing(null); setLive(null);
    store.getNotes(book.id, page).then(n => { if (off) return; notesPage.current = page; setNotes(n); }).catch(() => { if (!off) { notesPage.current = page; } });
    return () => { off = true; }; }, [page]);
  useEffect(() => () => { flushNotes(); }, []);
  useEffect(() => { try { localStorage.setItem("bk.tool", tool); localStorage.setItem("bk.penC", penC); localStorage.setItem("bk.hlC", hlC); localStorage.setItem("bk.sizeI", String(sizeI)); localStorage.setItem("bk.font", font); } catch {} }, [tool, penC, hlC, sizeI, font]);
  useEffect(() => { const el = pageEl.current; if (!el || typeof ResizeObserver === "undefined") return; const ro = new ResizeObserver(() => setPw(el.clientWidth || 600)); ro.observe(el); setPw(el.clientWidth || 600); return () => ro.disconnect(); }, [url]);
  useEffect(() => { const h = e => { if (popup || jump !== null || editing || mark) return; if (e.key === "ArrowRight" || e.key === "PageDown") go(1); if (e.key === "ArrowLeft" || e.key === "PageUp") go(-1); if (e.key === "Escape") onBack(); }; window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [popup, jump, page, editing, mark]);
  const go = d => setPage(p => Math.min(total, Math.max(1, p + d)));

  const onLoad = () => { // measure the page once it is on screen
    const img = imgRef.current; if (!img) return;
    try { const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight; const x = c.getContext("2d", {willReadFrequently: true}); x.drawImage(img, 0, 0);
      setLines(analyzePage(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height)); } catch { setLines([]); flash("This page could not be measured for tapping"); }
  };
  const reqRef = useRef(0); // each tap gets a number; a newer tap makes older, slower reads give up
  const tapAt = async (clientX, clientY) => {
    const img = imgRef.current; if (!img || !lines) return;
    const r = img.getBoundingClientRect(); const sx = img.naturalWidth / r.width;
    const hit = hitTest(lines, (clientX - r.left) * sx, (clientY - r.top) * sx);
    if (!hit) { setHl(null); flash("No text there. Tap on a word."); return; }
    const rid = ++reqRef.current;
    setHl(hit.word && {x0: hit.word.x0, x1: hit.word.x1, y0: hit.line.y0, y1: hit.line.y1});
    const key = `${page}:${hit.li}:${hit.wi}`;
    if (cache.current.has(key)) { setBusy(false); setPopup({...cache.current.get(key), page}); return; }
    setBusy(true);
    try {
      const cr = cropRect(hit.line, img.naturalWidth, img.naturalHeight); const sc = Math.min(2, 1100 / cr.w);
      const c = document.createElement("canvas"); c.width = Math.round(cr.w * sc); c.height = Math.round(cr.h * sc); const g = c.getContext("2d");
      g.drawImage(img, cr.x, cr.y, cr.w, cr.h, 0, 0, c.width, c.height);
      const W = hit.word; g.strokeStyle = "#e00"; g.lineWidth = 3; g.strokeRect((W.x0 - cr.x) * sc - 3, (hit.line.y0 - cr.y) * sc - 3, (W.x1 - W.x0) * sc + 6, (hit.line.y1 - hit.line.y0) * sc + 6);
      g.fillStyle = "#e00"; const mx = ((W.x0 + W.x1) / 2 - cr.x) * sc, by = (hit.line.y1 - cr.y) * sc + 4; g.beginPath(); g.moveTo(mx, by); g.lineTo(mx - 7, by + 11); g.lineTo(mx + 7, by + 11); g.fill();
      const res = await readWord({image: c.toDataURL("image/jpeg", 0.85)});
      cache.current.set(key, res);
      if (rid === reqRef.current) setPopup({...res, page}); // a newer tap wins: don't pop up an old word
    } catch (e) { if (rid === reqRef.current) flash(e?.message || "Could not read that word. Try again."); }
    finally { if (rid === reqRef.current) setBusy(false); }
  };
  // read-mode gestures: tap = look up the word (after a short wait, so a double-tap can zoom instead), swipe = turn page, two fingers = pinch-zoom
  const pd = e => {
    if (mark) return; rptrs.current.set(e.pointerId, {x: e.clientX, y: e.clientY});
    if (rptrs.current.size === 2) { const [a, b2] = [...rptrs.current.values()]; pinch.current = {d0: Math.hypot(a.x - b2.x, a.y - b2.y) || 1, z0: zoom}; down.current = null; clearTimeout(tapT.current); return; }
    down.current = {x: e.clientX, y: e.clientY, t: Date.now()};
  };
  const pm = e => {
    if (mark || !rptrs.current.has(e.pointerId)) return; rptrs.current.set(e.pointerId, {x: e.clientX, y: e.clientY});
    if (pinch.current && rptrs.current.size >= 2) { const [a, b2] = [...rptrs.current.values()]; const d = Math.hypot(a.x - b2.x, a.y - b2.y);
      zoomTo(pinch.current.z0 * d / pinch.current.d0, (a.x + b2.x) / 2, (a.y + b2.y) / 2); }
  };
  const pu = e => {
    if (mark) return; rptrs.current.delete(e.pointerId);
    if (pinch.current) { if (rptrs.current.size < 2) pinch.current = null; down.current = null; return; }
    const d = down.current; down.current = null; if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8) {
      const now = Date.now(), L = lastTap.current;
      if (now - L.t < 320 && Math.hypot(e.clientX - L.x, e.clientY - L.y) < 36) { // double-tap: zoom in on that spot, or back out
        clearTimeout(tapT.current); lastTap.current = {t: 0, x: 0, y: 0}; setHl(null); zoomTo(zoom > 1.2 ? 1 : 2.4, e.clientX, e.clientY); return;
      }
      lastTap.current = {t: now, x: e.clientX, y: e.clientY}; const cx = e.clientX, cy = e.clientY;
      clearTimeout(tapT.current); tapT.current = setTimeout(() => tapAt(cx, cy), 240); return;
    }
    if (zoom === 1 && Math.abs(dx) > 70 && Math.abs(dy) < 45) go(dx < 0 ? 1 : -1); // swipe left = next page
  };
  // ── annotation gestures (all in page-width units) ──
  const pt = e => { const r = pageEl.current.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.width]; };
  const strokeW = () => (tool === "hl" ? HL_SIZES : PEN_SIZES)[sizeI];
  const eraseR = () => 0.012 + sizeI * 0.008;
  const finishText = (t, keep) => { setEditing(null); if (!t) return; const cur = notesRef.current; const rest = cur.texts.filter(x => x.id !== t.id);
    if (keep && t.s.trim()) commit({...cur, texts: [...rest, t]}); else if (cur.texts.some(x => x.id === t.id)) commit({...cur, texts: rest}); };
  const mdown = e => {
    if (notesPage.current !== page) return; e.preventDefault(); ptrs.current.set(e.pointerId, 1);
    if (ptrs.current.size > 1) { gest.current = null; setLive(null); return; }   // second finger cancels
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
    const p = pt(e);
    if (editing) { finishText(editing, true); return; }
    if (tool === "pen" || tool === "hl") { gest.current = {k: "draw"}; setLive({id: noteId(), t: tool, c: tool === "hl" ? hlC : penC, w: strokeW(), pts: [p]}); }
    else if (tool === "eraser") { const r = eraseAt(notesRef.current, p[0], p[1], eraseR()); gest.current = {k: "erase", pushed: false}; if (r.changed) { commit(r.notes); gest.current.pushed = true; } }
    else if (tool === "text") { gest.current = {k: "text", p}; }
  };
  const mmove = e => {
    const g = gest.current; if (!g || !ptrs.current.has(e.pointerId)) return; const p = pt(e);
    if (g.k === "draw") { const l = liveRef.current; if (!l) return; const q = l.pts[l.pts.length - 1]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) >= 0.0012) setLive({...l, pts: [...l.pts, p]}); }
    else if (g.k === "erase") { const r = eraseAt(notesRef.current, p[0], p[1], eraseR()); if (r.changed) { if (!g.pushed) { commit(r.notes); g.pushed = true; } else changed(r.notes); } }
  };
  const mup = e => {
    ptrs.current.delete(e.pointerId); const g = gest.current; gest.current = null; if (!g) return;
    if (g.k === "draw") { const l = liveRef.current; setLive(null); if (l) commit({...notesRef.current, strokes: [...notesRef.current.strokes, l]}); }
    else if (g.k === "text") { const size = TEXT_SIZES[sizeI]; setEditing({id: noteId(), x: Math.max(0, g.p[0] - 0.01), y: Math.max(0, g.p[1] - size * 0.6), s: "", c: penC, f: font, size}); }
  };
  const mcancel = e => { ptrs.current.delete(e.pointerId); gest.current = null; setLive(null); };
  const textDown = (t, e) => { // existing text: tap = edit, drag = move
    if (tool !== "text" && tool !== "eraser") return; e.stopPropagation(); e.preventDefault();
    if (tool === "eraser") { commit({...notesRef.current, texts: notesRef.current.texts.filter(x => x.id !== t.id)}); return; }
    if (editing) finishText(editing, true);
    const r = pageEl.current.getBoundingClientRect(); const st = {sx: e.clientX, sy: e.clientY, ox: t.x, oy: t.y, moved: false, pushed: false};
    const mv = ev => { const dx = ev.clientX - st.sx, dy = ev.clientY - st.sy; if (!st.moved && Math.hypot(dx, dy) < 6) return; st.moved = true;
      const nt = {...t, x: Math.max(0, st.ox + dx / r.width), y: Math.max(0, st.oy + dy / r.width)}; const cur = notesRef.current; const next = {...cur, texts: cur.texts.map(x => x.id === t.id ? nt : x)};
      if (!st.pushed) { commit(next); st.pushed = true; } else changed(next); };
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); if (!st.moved) setEditing(notesRef.current.texts.find(x => x.id === t.id) || t); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };

  const onSaved = pp => (card, deckId) => {
    const w = {ar: card.arabicBase || card.surface || pp.word, en: card.english || "", page: pp.page || page, t: Date.now(), deck: deckId || "", cardId: card.id || ""};
    setWords(cur => cur.some(x => x.ar === w.ar && x.page === w.page) ? cur : [...cur, w]);
    store.addWord(book.id, w).catch(() => {});
  };
  const delWord = idx => { setWords(cur => cur.filter((_, i) => i !== idx)); store.removeWord(book.id, idx).catch(() => {}); };
  // zoom keeps the spot under your fingers (or the middle of the screen) in place
  const zoomTo = (nz, cx, cy) => {
    nz = Math.min(4, Math.max(1, Math.round(nz * 20) / 20)); const sc = scrollRef.current; if (!sc) { setZoom(nz); return; }
    const r = sc.getBoundingClientRect(); const ax = cx ?? r.left + r.width / 2, ay = cy ?? r.top + r.height / 2;
    anchor.current = {fx: (sc.scrollLeft + ax - r.left) / sc.scrollWidth, fy: (sc.scrollTop + ay - r.top) / sc.scrollHeight, ox: ax - r.left, oy: ay - r.top}; setZoom(nz);
  };
  useLayoutEffect(() => { const a = anchor.current, sc = scrollRef.current; if (!a || !sc) return; anchor.current = null; sc.scrollLeft = a.fx * sc.scrollWidth - a.ox; sc.scrollTop = a.fy * sc.scrollHeight - a.oy; }, [zoom]);
  const z = d => zoomTo(zoom + d);
  const nat = imgRef.current ? {w: imgRef.current.naturalWidth, h: imgRef.current.naturalHeight} : null;
  return (
    <div className="bk-reader"><style>{BK_CSS}</style>
      <div className="bk-rtop">
        {!mark && <button className="bk-rbtn" onClick={onBack} aria-label="Back to my books"><ArrowLeft size={16}/></button>}
        <div style={{flex: 1, minWidth: 0, fontSize: 14, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis"}}>{mark ? (saveSt === "saving" ? "Saving…" : saveSt === "saved" ? "Saved ✓" : saveSt === "error" ? "Not saved" : "Marking up") : book.title}</div>
        {mark && <button className="bk-rbtn" onClick={undo} disabled={!undoN} aria-label="Undo"><Undo2 size={16}/></button>}
        {mark && <button className="bk-rbtn" onClick={redo} disabled={!redoN} aria-label="Redo"><Redo2 size={16}/></button>}
        {!mark && <button className="bk-rbtn" onClick={() => { setMark(true); setHl(null); }} aria-label="Annotate this page"><Pencil size={16}/></button>}
        {!mark && <button className="bk-rbtn" onClick={() => { const next = favs.includes(page) ? favs.filter(x => x !== page) : [...favs, page].sort((a, b) => a - b); setFavs(next); store.patchBook(book.id, {favs: next}).catch(() => {}); flash(favs.includes(page) ? "Removed from favourite pages" : "Page " + page + " saved as a favourite"); }} aria-label="Favourite this page"><Star size={16} fill={favs.includes(page) ? "#f5b50a" : "none"} color={favs.includes(page) ? "#f5b50a" : "#fff"}/></button>}
        {!mark && favs.length > 0 && <button className="bk-rbtn" onClick={() => setShowFavs(true)} aria-label="Favourite pages" style={{minWidth: 0, padding: "0 10px", fontSize: 12.5}}>{favs.length}</button>}
        {!mark && <button className="bk-rbtn" onClick={() => setShowWords(true)} aria-label="Words saved from this book" style={{position: "relative"}}><ListChecks size={16}/>{words.length > 0 && <span className="bk-badge">{words.length}</span>}</button>}
        {!mark && onDictionary && <button className="bk-rbtn" onClick={onDictionary} aria-label="Open the dictionary"><BookOpen size={16}/></button>}
        <button className="bk-rbtn" onClick={() => z(-0.5)} disabled={zoom <= 1} aria-label="Zoom out"><ZoomOut size={16}/></button>
        <button className="bk-rbtn" onClick={() => z(0.5)} disabled={zoom >= 4} aria-label="Zoom in"><ZoomIn size={16}/></button>
        {mark && <button className="bk-rbtn on" onClick={() => { finishText(editing, true); setMark(false); }} aria-label="Done annotating"><Check size={16}/> Done</button>}
      </div>
      <div className="bk-scroll" ref={scrollRef} onPointerDown={pd} onPointerMove={pm} onPointerUp={pu} onPointerCancel={e => { rptrs.current.delete(e.pointerId); down.current = null; pinch.current = null; }}>
        <div className="bk-page" ref={pageEl} style={{width: `${zoom * 100}%`, minHeight: url ? undefined : "60vh"}}>
          {url ? <img ref={imgRef} src={url} crossOrigin="anonymous" alt={`Page ${page}`} onLoad={onLoad} draggable={false}/> : <div style={{display: "flex", justifyContent: "center", paddingTop: 80}}><RefreshCw size={22} className="spin" color="#999"/></div>}
          {nat && nat.w > 0 && <svg className="bk-ink" viewBox={`0 0 1 ${nat.h / nat.w}`} preserveAspectRatio="none">
            {[...notes.strokes, ...(live ? [live] : [])].map(st => <path key={st.id} d={strokePath(st.pts)} fill="none" stroke={st.c} strokeWidth={st.w} strokeLinecap={st.t === "hl" ? "butt" : "round"} strokeLinejoin="round" style={st.t === "hl" ? {mixBlendMode: "multiply", opacity: 0.55} : undefined}/>)}
          </svg>}
          {notes.texts.map(t => editing?.id === t.id ? null : <div key={t.id} className={"bk-txt" + (mark && (tool === "text" || tool === "eraser") ? " act" : "")} dir="auto" onPointerDown={e => textDown(t, e)} style={{left: `${t.x * 100}%`, top: `${t.y * 100}%`, fontSize: t.size * pw, color: t.c, fontFamily: FONTS.find(f => f.id === t.f)?.css}}>{t.s}</div>)}
          {editing && <textarea className="bk-txt edit" dir="auto" autoFocus rows={1} value={editing.s} placeholder="Type…" onChange={e => setEditing({...editing, s: e.target.value})} onBlur={() => finishText(editing, true)}
            onPointerDown={e => e.stopPropagation()} onKeyDown={e => { if (e.key === "Escape") finishText(editing, false); }}
            style={{left: `${editing.x * 100}%`, top: `${editing.y * 100}%`, fontSize: editing.size * pw, color: editing.c, fontFamily: FONTS.find(f => f.id === editing.f)?.css, width: `${Math.min(0.9 - editing.x, 0.6) * 100}%`}}/>}
          {mark && tool !== "hand" && <div className="bk-draw" onPointerDown={mdown} onPointerMove={mmove} onPointerUp={mup} onPointerCancel={mcancel}/>}
          {hl && nat && nat.w > 0 && <div className="bk-hl" style={{left: `${(hl.x0 / nat.w) * 100}%`, top: `${(hl.y0 / nat.h) * 100}%`, width: `${((hl.x1 - hl.x0) / nat.w) * 100}%`, height: `${((hl.y1 - hl.y0) / nat.h) * 100}%`}}/>}
        </div>
        {(busy || msg) && <div className="bk-toast">{busy ? "Reading the word… (tap another word to skip)" : msg}</div>}
      </div>
      {mark && <div className="bk-dock">
        <div className="bk-row">
          {[["hand", Hand, "Move"], ["pen", Pencil, "Pen"], ["hl", Highlighter, "Highlight"], ["eraser", Eraser, "Eraser"], ["text", Type, "Text"]].map(([k, I, l]) => <button key={k} className={"bk-tool" + (tool === k ? " on" : "")} onClick={() => { if (editing) finishText(editing, true); setTool(k); }} aria-label={l}><I size={18}/><span>{l}</span></button>)}
        </div>
        {tool !== "hand" && <div className="bk-row opts">
          {[0, 1, 2].map(i => <button key={i} className={"bk-sz" + (sizeI === i ? " on" : "")} onClick={() => { setSizeI(i); if (editing && tool === "text") setEditing({...editing, size: TEXT_SIZES[i]}); }} aria-label={"Size " + (i + 1)}><i style={{width: 5 + i * 5, height: 5 + i * 5}}/></button>)}
          <span style={{width: 4, flexShrink: 0}}/>
          {(tool === "pen" || tool === "text") && PEN_COLORS.map(c => <button key={c} className={"bk-sw" + (penC === c ? " on" : "")} style={{background: c}} onClick={() => { setPenC(c); if (editing) setEditing({...editing, c}); }} aria-label={"Colour " + c}/>)}
          {tool === "hl" && HL_COLORS.map(c => <button key={c} className={"bk-sw" + (hlC === c ? " on" : "")} style={{background: c}} onClick={() => setHlC(c)} aria-label={"Highlighter " + c}/>)}
        </div>}
        {tool === "text" && <div className="bk-row opts">
          {FONTS.map(f => <button key={f.id} className={"bk-font" + (font === f.id ? " on" : "")} style={{fontFamily: f.css}} onClick={() => { setFont(f.id); if (editing) setEditing({...editing, f: f.id}); }}>{f.label}</button>)}
        </div>}
        <div className="bk-save">{tool === "hand" ? "Drag to scroll the zoomed page" : tool === "text" ? "Tap the page to type · tap a note to edit · drag to move" : tool === "eraser" ? "Rub over a mark or note to remove it" : "Notes are saved with this book"}</div>
      </div>}
      <div className="bk-rbot">
        <button className="bk-rbtn" onClick={() => go(-1)} disabled={page <= 1}><ChevronRight size={16} style={{transform: "rotate(180deg)"}}/> Prev</button>
        {jump === null
          ? <button className="bk-rbtn" onClick={() => setJump(String(page))} style={{minWidth: 96}}>{page} / {total}</button>
          : <form onSubmit={e => { e.preventDefault(); const n = parseInt(jump, 10); if (n >= 1 && n <= total) setPage(n); setJump(null); }}><input autoFocus inputMode="numeric" value={jump} onChange={e => setJump(e.target.value)} onBlur={() => setJump(null)} style={{width: 80, height: 38, borderRadius: 100, border: "none", textAlign: "center", fontSize: 15, background: "#fff", color: "#000"}}/></form>}
        <button className="bk-rbtn" onClick={() => go(1)} disabled={page >= total}>Next <ChevronRight size={16}/></button>
      </div>
      {showWords && (
        <div className="bk-sheet-bg" onClick={e => { if (e.target === e.currentTarget) setShowWords(false); }}><div className="bk-sheet">
          <div style={{display: "flex", alignItems: "center", marginBottom: 8}}><div style={{fontWeight: 700, fontSize: 17, flex: 1}}>Words from this book <span style={{color: "#888", fontWeight: 500}}>({words.length})</span></div><button className="bk-rbtn" onClick={() => setShowWords(false)} aria-label="Close"><X size={16}/></button></div>
          {words.length === 0 ? <div style={{padding: "28px 8px", textAlign: "center", color: "#888", fontSize: 14, lineHeight: 1.6}}>No words yet.<br/>Tap a word on a page and choose <b>Add to flashcards</b>. It will be listed here with its page.</div>
            : <div className="bk-wlist">{[...words.map((w, i) => ({w, i}))].sort((a, b) => a.w.page - b.w.page || a.i - b.i).map(({w, i}) => (
              <div key={i} className="bk-wrow">
                <button className="bk-wmain" onClick={() => { setPage(w.page); setShowWords(false); }}>
                  <span className="bk-war" dir="rtl">{w.ar}</span>
                  <span className="bk-wen">{w.en || "—"}{deckName && w.deck && deckName(w.deck) ? ` · ${deckName(w.deck)}` : ""}</span>
                </button>
                <span className="bk-wpg">p. {w.page}</span>
                <button className="bk-wx" onClick={() => delWord(i)} aria-label="Remove from this list" title="Remove from this list (the card stays in your deck)"><X size={14}/></button>
              </div>))}</div>}
        </div></div>)}
      {showFavs && (
        <div className="bk-sheet-bg" onClick={e => { if (e.target === e.currentTarget) setShowFavs(false); }}><div className="bk-sheet">
          <div style={{display: "flex", alignItems: "center", marginBottom: 8}}><div style={{fontWeight: 700, fontSize: 17, flex: 1}}>Favourite pages <span style={{color: "#888", fontWeight: 500}}>({favs.length})</span></div><button className="bk-rbtn" onClick={() => setShowFavs(false)} aria-label="Close"><X size={16}/></button></div>
          <div className="bk-wlist">{favs.map(n => (
            <div key={n} className="bk-wrow"><button className="bk-wmain" onClick={() => { setPage(n); setShowFavs(false); }}><span className="bk-wen" style={{fontSize: 15}}>Page {n}</span></button>
              <button className="bk-wx" onClick={() => { const next = favs.filter(x => x !== n); setFavs(next); store.patchBook(book.id, {favs: next}).catch(() => {}); if (!next.length) setShowFavs(false); }} aria-label="Remove favourite"><X size={14}/></button></div>))}</div>
        </div></div>)}
      {popup && renderWordPopup(popup, () => setPopup(null), onSaved(popup))}
    </div>
  );
}
