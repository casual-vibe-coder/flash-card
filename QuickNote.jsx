// Quick note: a small button on every screen that opens a scratchpad. Write something, keep it for later, or throw it away.
// Saved on this device (localStorage) as you type, so closing the panel or refreshing never loses it.
import React, {useState, useEffect, useRef} from "react";
import {StickyNote, X, Trash2, Check} from "lucide-react";

const KEY = "quicknote:v1";
const load = () => { try { return localStorage.getItem(KEY) || ""; } catch { return ""; } };
const save = t => { try { if (t) localStorage.setItem(KEY, t); else localStorage.removeItem(KEY); } catch {} };

export default function QuickNote({hidden}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(load);
  const [sure, setSure] = useState(false);
  const taRef = useRef(null);
  useEffect(() => { const t = setTimeout(() => save(text), 250); return () => clearTimeout(t); }, [text]);
  useEffect(() => { if (open) setTimeout(() => taRef.current?.focus(), 60); else setSure(false); }, [open]);
  if (hidden) return null;
  const has = text.trim().length > 0;
  return (<>
    <style>{`.qn-fab{position:fixed;left:12px;bottom:calc(140px + env(safe-area-inset-bottom,0px));z-index:70;width:44px;height:44px;border-radius:50%;border:1.5px solid var(--border);cursor:pointer;display:flex;align-items:center;justify-content:center;background:var(--surface);color:var(--accent);box-shadow:0 6px 18px rgba(0,0,0,.14)}
.qn-dot{position:absolute;top:6px;right:6px;width:9px;height:9px;border-radius:50%;background:var(--accent)}
.qn-bg{position:fixed;inset:0;z-index:95;background:rgba(0,0,0,.35);display:flex;align-items:flex-end;justify-content:center}
.qn-sheet{width:100%;max-width:520px;background:var(--surface);border-radius:20px 20px 0 0;padding:14px 16px calc(16px + env(safe-area-inset-bottom,0px));display:flex;flex-direction:column;gap:10px}
.qn-ta{width:100%;min-height:38vh;max-height:60vh;resize:vertical;border:1.5px solid var(--border);border-radius:var(--rs);background:var(--bg,var(--surface2));color:var(--text);padding:12px;font:inherit;font-size:16px;line-height:1.55}`}</style>
    <button className="qn-fab" aria-label="Quick note" title="Quick note" onClick={() => setOpen(true)}><StickyNote size={20}/>{has && <span className="qn-dot"/>}</button>
    {open && <div className="qn-bg" onClick={e => { if (e.target === e.currentTarget) setOpen(false); }}><div className="qn-sheet" role="dialog" aria-label="Quick note">
      <div style={{display: "flex", alignItems: "center"}}><div style={{fontWeight: 700, fontSize: 17, flex: 1}}>Quick note</div><button className="btn btn-ghost" aria-label="Close" onClick={() => setOpen(false)} style={{width: 36, height: 36}}><X size={16}/></button></div>
      <textarea ref={taRef} className="qn-ta" dir="auto" placeholder="Write anything…" value={text} onChange={e => { setText(e.target.value); setSure(false); }}/>
      <div style={{fontSize: 12, color: "var(--text3)"}}>Saved on this device as you type.</div>
      <div style={{display: "flex", gap: 8}}>
        <button className="btn btn-primary" style={{flex: 1, padding: 12, borderRadius: "var(--rs)"}} onClick={() => setOpen(false)}><Check size={14}/> Keep it</button>
        {has && (sure
          ? <button className="btn" style={{background: "var(--weak)", color: "#fff", padding: "12px 16px", borderRadius: "var(--rs)"}} onClick={() => { setText(""); save(""); setOpen(false); }}>Throw away?</button>
          : <button className="btn" style={{background: "var(--surface2)", color: "var(--text2)", padding: "12px 16px", borderRadius: "var(--rs)"}} onClick={() => setSure(true)}><Trash2 size={14}/> Throw away</button>)}
      </div>
    </div></div>}
  </>);
}
