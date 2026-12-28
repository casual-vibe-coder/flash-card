// Quick note: a small button on every screen that opens a scratchpad. Draw with a stylus (pen / marker / pencil, colours)
// or switch to typing. Keep it for later, or throw it away. Saved on this device (localStorage) as you go,
// so closing the panel or refreshing never loses it.
import React, {useState, useEffect, useRef, useCallback} from "react";
import {StickyNote, X, Trash2, Check, Pen, Highlighter, Pencil, Eraser, Undo2, Type} from "lucide-react";

const KEY = "quicknote:v1";          // typed text
const INK = "quicknote:ink:v1";      // drawn strokes
const load = () => { try { return localStorage.getItem(KEY) || ""; } catch { return ""; } };
const save = t => { try { if (t) localStorage.setItem(KEY, t); else localStorage.removeItem(KEY); } catch {} };
const loadInk = () => { try { const a = JSON.parse(localStorage.getItem(INK) || "[]"); return Array.isArray(a) ? a : []; } catch { return []; } };
const saveInk = s => { try { if (s.length) localStorage.setItem(INK, JSON.stringify(s)); else localStorage.removeItem(INK); } catch {} };

const COLORS = ["#1b1b1f", "#1d4ed8", "#dc2626", "#16a34a", "#ea8a00", "#7c3aed"];
// width is a fraction of the canvas width so a note looks the same at any size.
const TOOLS = {
  pen:    {w: 0.0055, alpha: 1,    label: "Pen",    Icon: Pen},
  marker: {w: 0.028,  alpha: 0.42, label: "Marker", Icon: Highlighter},
  pencil: {w: 0.0028, alpha: 0.78, label: "Pencil", Icon: Pencil},
};

function drawStroke(ctx, s, W, H) {
  const t = TOOLS[s.tool] || TOOLS.pen, pts = s.pts; if (!pts.length) return;
  ctx.save(); ctx.globalAlpha = t.alpha; ctx.strokeStyle = s.color; ctx.fillStyle = s.color; ctx.lineCap = "round"; ctx.lineJoin = "round";
  const base = t.w * W;
  if (pts.length === 1) { ctx.beginPath(); ctx.arc(pts[0][0] * W, pts[0][1] * H, base / 2 * (s.tool === "pen" ? 1.4 : 1), 0, 7); ctx.fill(); ctx.restore(); return; }
  if (s.tool === "pen") { // pressure changes the width, so it is drawn segment by segment
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i][2] || 0.5; ctx.lineWidth = base * (0.55 + p * 1.1);
      ctx.beginPath(); ctx.moveTo(pts[i - 1][0] * W, pts[i - 1][1] * H); ctx.lineTo(pts[i][0] * W, pts[i][1] * H); ctx.stroke();
    }
  } else { // one smooth path so the see-through marker does not darken where it overlaps itself
    ctx.lineWidth = base; ctx.beginPath(); ctx.moveTo(pts[0][0] * W, pts[0][1] * H);
    for (let i = 1; i < pts.length - 1; i++) { const mx = (pts[i][0] + pts[i + 1][0]) / 2 * W, my = (pts[i][1] + pts[i + 1][1]) / 2 * H; ctx.quadraticCurveTo(pts[i][0] * W, pts[i][1] * H, mx, my); }
    const l = pts[pts.length - 1]; ctx.lineTo(l[0] * W, l[1] * H); ctx.stroke();
  }
  ctx.restore();
}

export default function QuickNote({hidden}) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState("draw");          // draw | type
  const [text, setText] = useState(load);
  const [strokes, setStrokes] = useState(loadInk);
  const [tool, setTool] = useState("pen");           // pen | marker | pencil | eraser
  const [color, setColor] = useState(COLORS[0]);
  const [sure, setSure] = useState(false);
  const taRef = useRef(null), cvRef = useRef(null), live = useRef(null), penSeen = useRef(false), strokesRef = useRef(strokes);
  strokesRef.current = strokes;

  useEffect(() => { const t = setTimeout(() => save(text), 250); return () => clearTimeout(t); }, [text]);
  useEffect(() => { const t = setTimeout(() => saveInk(strokes), 150); return () => clearTimeout(t); }, [strokes]);
  useEffect(() => { if (open && mode === "type") setTimeout(() => taRef.current?.focus(), 60); if (!open) setSure(false); }, [open, mode]);

  const redraw = useCallback((extra) => {
    const c = cvRef.current; if (!c) return;
    const r = c.getBoundingClientRect(), dpr = window.devicePixelRatio || 1, w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
    if (!w || !h) return;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const ctx = c.getContext("2d"); ctx.clearRect(0, 0, w, h);
    for (const s of strokesRef.current) drawStroke(ctx, s, w, h);
    if (extra) drawStroke(ctx, extra, w, h);
  }, []);
  useEffect(() => { if (!open || mode !== "draw") return; const f = () => redraw(live.current); const id = requestAnimationFrame(f); window.addEventListener("resize", f); return () => { cancelAnimationFrame(id); window.removeEventListener("resize", f); }; }, [open, mode, strokes, redraw]);

  const pos = e => { const r = cvRef.current.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]; };
  const eraseAt = e => {
    const [x, y] = pos(e), r = cvRef.current.getBoundingClientRect(), px = x * r.width, py = y * r.height;
    // distance (in screen pixels) from the eraser to each line segment of the stroke, not just its points
    const near = (a, b) => { const ax = a[0] * r.width, ay = a[1] * r.height, bx = b[0] * r.width, by = b[1] * r.height, dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
      const t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0; return Math.hypot(px - (ax + t * dx), py - (ay + t * dy)) < 14; };
    const hit = s => s.pts.length === 1 ? near(s.pts[0], s.pts[0]) : s.pts.some((p, i) => i && near(s.pts[i - 1], p));
    if (strokesRef.current.some(hit)) { const next = strokesRef.current.filter(s => !hit(s)); strokesRef.current = next; setStrokes(next); setSure(false); }
  };
  const down = e => {
    if (e.pointerType === "pen") penSeen.current = true;
    if (e.pointerType === "touch" && penSeen.current) return;   // palm rejection once a stylus has been used
    e.preventDefault(); try { cvRef.current.setPointerCapture(e.pointerId); } catch {}
    if (tool === "eraser") { live.current = {erase: true}; eraseAt(e); return; }
    const [x, y] = pos(e); live.current = {tool, color, pts: [[x, y, e.pressure || 0.5]], id: e.pointerId}; redraw(live.current);
  };
  const move = e => {
    const L = live.current; if (!L) return;
    if (L.erase) { eraseAt(e); return; }
    if (e.pointerId !== L.id) return;
    const evs = e.nativeEvent.getCoalescedEvents ? e.nativeEvent.getCoalescedEvents() : [];
    for (const ev of (evs.length ? evs : [e.nativeEvent])) { const [x, y] = pos(ev); L.pts.push([x, y, ev.pressure || 0.5]); }
    redraw(L);
  };
  const up = () => {
    const L = live.current; live.current = null; if (!L || L.erase) return;
    const next = [...strokesRef.current, {tool: L.tool, color: L.color, pts: L.pts}]; strokesRef.current = next; setStrokes(next); setSure(false);
  };
  const undo = () => { const n = strokes.slice(0, -1); strokesRef.current = n; setStrokes(n); };

  if (hidden) return null;
  const has = text.trim().length > 0 || strokes.length > 0;
  const throwAway = () => { setText(""); save(""); strokesRef.current = []; setStrokes([]); saveInk([]); setSure(false); setOpen(false); };
  return (<>
    <style>{`.qn-fab{position:fixed;left:12px;bottom:calc(140px + env(safe-area-inset-bottom,0px));z-index:70;width:44px;height:44px;border-radius:50%;border:1.5px solid var(--border);cursor:pointer;display:flex;align-items:center;justify-content:center;background:var(--surface);color:var(--accent);box-shadow:0 6px 18px rgba(0,0,0,.14)}
.qn-dot{position:absolute;top:6px;right:6px;width:9px;height:9px;border-radius:50%;background:var(--accent)}
.qn-bg{position:fixed;inset:0;z-index:95;background:rgba(0,0,0,.35);display:flex;align-items:flex-end;justify-content:center}
.qn-sheet{width:100%;max-width:560px;background:var(--surface);border-radius:20px 20px 0 0;padding:14px 16px calc(16px + env(safe-area-inset-bottom,0px));display:flex;flex-direction:column;gap:10px}
.qn-ta{width:100%;min-height:46vh;max-height:60vh;resize:vertical;border:1.5px solid var(--border);border-radius:var(--rs);background:var(--bg,var(--surface2));color:var(--text);padding:12px;font:inherit;font-size:16px;line-height:1.55}
.qn-paper{position:relative;height:50vh;min-height:260px;border:1.5px solid var(--border);border-radius:var(--rs);background:#fffdf6;overflow:hidden}
.qn-cv{position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:crosshair}
.qn-tools{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.qn-t{width:40px;height:40px;border-radius:10px;border:1.5px solid var(--border);background:var(--surface2);color:var(--text2);display:flex;align-items:center;justify-content:center;cursor:pointer}
.qn-t.on{background:var(--accent);border-color:var(--accent);color:#fff}
.qn-c{width:28px;height:28px;border-radius:50%;border:2px solid var(--surface);box-shadow:0 0 0 1.5px var(--border);cursor:pointer;padding:0}
.qn-c.on{box-shadow:0 0 0 2.5px var(--accent)}
.qn-seg{display:flex;border:1.5px solid var(--border);border-radius:10px;overflow:hidden}
.qn-seg button{border:0;background:var(--surface2);color:var(--text2);padding:6px 12px;font:inherit;font-size:13px;font-weight:600;cursor:pointer;display:flex;gap:5px;align-items:center}
.qn-seg button.on{background:var(--accent);color:#fff}`}</style>
    <button className="qn-fab" aria-label="Quick note" title="Quick note" onClick={() => setOpen(true)}><StickyNote size={20}/>{has && <span className="qn-dot"/>}</button>
    {open && <div className="qn-bg" onClick={e => { if (e.target === e.currentTarget) setOpen(false); }}><div className="qn-sheet" role="dialog" aria-label="Quick note">
      <div style={{display: "flex", alignItems: "center", gap: 8}}>
        <div style={{fontWeight: 700, fontSize: 17, flex: 1}}>Quick note</div>
        <div className="qn-seg"><button className={mode === "draw" ? "on" : ""} onClick={() => setMode("draw")}><Pen size={14}/> Draw</button><button className={mode === "type" ? "on" : ""} onClick={() => setMode("type")}><Type size={14}/> Type</button></div>
        <button className="btn btn-ghost" aria-label="Close" onClick={() => setOpen(false)} style={{width: 36, height: 36}}><X size={16}/></button>
      </div>
      {mode === "draw" ? <>
        <div className="qn-tools">
          {Object.entries(TOOLS).map(([k, t]) => <button key={k} className={"qn-t" + (tool === k ? " on" : "")} aria-label={t.label} title={t.label} onClick={() => setTool(k)}><t.Icon size={18}/></button>)}
          <button className={"qn-t" + (tool === "eraser" ? " on" : "")} aria-label="Eraser" title="Eraser (removes a whole stroke)" onClick={() => setTool("eraser")}><Eraser size={18}/></button>
          <button className="qn-t" aria-label="Undo" title="Undo" disabled={!strokes.length} style={{opacity: strokes.length ? 1 : .4}} onClick={undo}><Undo2 size={18}/></button>
          <div style={{display: "flex", gap: 8, marginLeft: 6, alignItems: "center"}}>{COLORS.map(c => <button key={c} className={"qn-c" + (color === c && tool !== "eraser" ? " on" : "")} aria-label={"Colour " + c} style={{background: c}} onClick={() => { setColor(c); if (tool === "eraser") setTool("pen"); }}/>)}</div>
        </div>
        <div className="qn-paper"><canvas ref={cvRef} className="qn-cv" aria-label="Drawing area" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}/></div>
      </> : <textarea ref={taRef} className="qn-ta" dir="auto" placeholder="Write anything…" value={text} onChange={e => { setText(e.target.value); setSure(false); }}/>}
      <div style={{fontSize: 12, color: "var(--text3)"}}>Saved on this device as you go. Drawing and typing are kept separately.</div>
      <div style={{display: "flex", gap: 8}}>
        <button className="btn btn-primary" style={{flex: 1, padding: 12, borderRadius: "var(--rs)"}} onClick={() => setOpen(false)}><Check size={14}/> Keep it</button>
        {has && (sure
          ? <button className="btn" style={{background: "var(--weak)", color: "#fff", padding: "12px 16px", borderRadius: "var(--rs)"}} onClick={throwAway}>Throw away?</button>
          : <button className="btn" style={{background: "var(--surface2)", color: "var(--text2)", padding: "12px 16px", borderRadius: "var(--rs)"}} onClick={() => setSure(true)}><Trash2 size={14}/> Throw away</button>)}
      </div>
    </div></div>}
  </>);
}
