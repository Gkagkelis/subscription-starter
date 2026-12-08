'use client';
// HYPERADAR 2027 — Κοινό σύστημα σχεδιασμού των νέων σελίδων (Pricing, Demo, Studio, Admin).
// Πρότυπο: η αρχική hyperadar.eu (app/hyperadar/page.tsx) — ίδιο off-white, μαύρο, lime, Literata/Georgia στους τίτλους,
// sans του συστήματος στο interface, στρογγυλεμένες κάρτες, «χάπια» κουμπιά, τονισμένες επιφάνειες. Καμία νέα ταυτότητα.
import { useState, type PropsWithChildren, type ReactNode } from 'react';
import { hxHref } from '@/lib/hyperadar/publicRoutes';

export const T = {
  paper: '#FAF7F2', panel: '#F3EEE3', card: '#FFFFFF', line: '#E8E3D9', ink: '#1F1E1B', black: '#141413', mut: '#6B675F', soft: '#736E66',
  neon: '#D9F21C', track: '#EEE9DE',
  olive: '#3C4F12', oliveBg: '#EAF2C8', plum: '#7A2E4C', plumBg: '#F7E4EA', clay: '#8A4A2B', clayBg: '#F9E3D6', stone: '#3C3A36', stoneBg: '#ECEBE7',
  ok: '#2F5A1E', warn: '#8A4A2B', bad: '#9B2C2C', badBg: '#FBEAEA'
};
export const SERIF = 'Literata, Georgia, serif';
export const pct = (n: number | null | undefined, d = 1) => (n == null || isNaN(n) ? '—' : `${Number(n.toFixed(d)).toLocaleString('el-GR')}%`);
export const eur = (n: number, d = 0) => `${n.toLocaleString('el-GR', { minimumFractionDigits: d, maximumFractionDigits: d })}€`;
export const num = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('el-GR'));

// Ένα σύνολο κανόνων για όλες τις σελίδες· προθέματα hx- ώστε να μη συγκρούονται με το υπόλοιπο site.
export const DS_CSS = `
.hx{background:${T.paper};color:${T.ink};min-height:100vh;font-size:16px;line-height:1.55;-webkit-font-smoothing:antialiased}
.hx *{box-sizing:border-box}
:where(.hx) a{color:inherit;text-decoration:none}
:where(.hx) p{margin:0}
.hx :focus{outline:none;box-shadow:none}
.hx :focus-visible{outline:2px solid ${T.black};outline-offset:3px;border-radius:10px}
.hx-wrap{max-width:1152px;margin:0 auto;padding:0 20px}
@media(min-width:640px){.hx-wrap{padding:0 24px}}
.hx-serif{font-family:${SERIF}}
.hx-h1{font-family:${SERIF};font-weight:600;letter-spacing:-.01em;line-height:1.1;font-size:clamp(34px,5.4vw,60px);margin:0}
.hx-h2{font-family:${SERIF};font-weight:600;letter-spacing:-.005em;line-height:1.18;font-size:clamp(26px,3.2vw,34px);margin:0}
.hx-h3{font-family:${SERIF};font-weight:600;line-height:1.25;font-size:21px;margin:0}
.hx-lead{color:${T.mut};font-size:17px;line-height:1.6;max-width:640px}
.hx-small{font-size:13px;color:${T.mut};line-height:1.5}
.hx-label{font-size:12.5px;color:${T.mut};font-weight:600}
.hx-pill{display:inline-flex;align-items:center;gap:6px;border:1px solid ${T.line};border-radius:999px;padding:4px 12px;font-size:12.5px;font-weight:600;color:${T.mut};background:transparent}
.hx-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;border-radius:999px;padding:12px 22px;font-weight:700;font-size:15px;line-height:1.2;border:1px solid transparent;cursor:pointer;transition:background-color .15s,color .15s,border-color .15s,transform .1s;text-align:center;white-space:nowrap}
.hx-btn:active{transform:translateY(1px)}
.hx-btn[disabled],.hx-btn[aria-disabled="true"]{cursor:not-allowed;opacity:.55;transform:none}
.hx-btn-ink{background:${T.black};color:${T.neon}}
.hx-btn-ink:hover:not([disabled]){background:#2A2925}
.hx-btn-neon{background:${T.neon};color:${T.black}}
.hx-btn-neon:hover:not([disabled]){background:#CBE313}
.hx-btn-line{background:transparent;color:${T.ink};border-color:${T.black}}
.hx-btn-line:hover:not([disabled]){background:${T.black};color:#fff}
.hx-btn-quiet{background:#fff;color:${T.ink};border-color:${T.line};font-weight:600}
.hx-btn-quiet:hover:not([disabled]){border-color:${T.ink}}
.hx-btn-sm{padding:8px 14px;font-size:13.5px}
.hx-btn-block{width:100%;white-space:normal}
.hx-card{background:#fff;border:1px solid ${T.line};border-radius:16px}
.hx-panel{background:${T.panel};border-radius:24px}
.hx-dark{background:${T.black};color:#fff;border-radius:24px}
.hx-seg{justify-self:start;align-self:start;display:inline-flex;background:#fff;border:1px solid ${T.line};border-radius:999px;padding:4px;gap:2px;max-width:100%;overflow-x:auto}
.hx-seg button{border:0;background:transparent;border-radius:999px;padding:8px 14px;font-size:14px;font-weight:600;color:${T.mut};cursor:pointer;white-space:nowrap}
.hx-seg button[aria-pressed="true"],.hx-seg button[aria-selected="true"]{background:${T.black};color:#fff}
.hx-seg button:hover:not([aria-pressed="true"]):not([aria-selected="true"]){color:${T.ink}}
.hx-tag{white-space:nowrap;display:inline-flex;align-items:center;border-radius:999px;padding:3px 10px;font-size:12px;font-weight:700;line-height:1.4}
.hx-table{width:100%;border-collapse:separate;border-spacing:0;font-size:14px}
.hx-table th,.hx-table td{padding:12px 14px;border-bottom:1px solid ${T.line};text-align:left;vertical-align:top}
.hx-table thead th{font-size:13px;color:${T.mut};font-weight:600;background:${T.paper};position:sticky;top:0;z-index:1}
.hx-table tbody th{font-weight:500;color:${T.ink}}
.hx-scroll{overflow-x:auto;-webkit-overflow-scrolling:touch}
.hx-input{border:1px solid ${T.line};border-radius:12px;padding:10px 12px;font-size:14px;background:#fff;color:${T.ink};min-width:0}
.hx-input:hover{border-color:#CFC8BA}
.hx details>summary{list-style:none;cursor:pointer}
.hx details>summary::-webkit-details-marker{display:none}
.hx-sum{display:flex;align-items:center;justify-content:space-between;gap:12px}
.hx-sum:after{content:"+";font-size:20px;line-height:1;color:${T.mut};transition:transform .15s}
.hx details[open]>.hx-sum:after{content:"−"}
.hx-skel{background:linear-gradient(90deg,${T.track} 0%,#F6F2EA 50%,${T.track} 100%);background-size:200% 100%;animation:hxsk 1.4s ease-in-out infinite;border-radius:10px}
@keyframes hxsk{0%{background-position:100% 0}100%{background-position:-100% 0}}
@media (prefers-reduced-motion:reduce){.hx-skel{animation:none}.hx-btn{transition:none}}
.hx-grid{display:grid;gap:16px}
.hx-nav a{color:${T.mut};font-weight:600;font-size:14px;padding:10px 2px}
.hx-foot a{display:inline-block;padding:8px 0}
.hx-tap{display:inline-block;padding:8px 0}
.hx-nav a:hover,.hx-nav a[aria-current="page"]{color:${T.ink}}
.hx-nav a[aria-current="page"]{text-decoration:underline;text-decoration-thickness:2px;text-underline-offset:6px;text-decoration-color:${T.neon}}
.hx-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
`;

// Σύνδεσμοι από το publicRoutes: με τα flags κλειστά = τα URLs προεπισκόπησης· στο λανσάρισμα = /demo, /pricing, /studio (ή /simulator)
const NAV: [string, string, string][] = [['how', 'Πώς δουλεύει', '/hyperadar#how'], ['demo', 'Demo', hxHref('demo')], ['pricing', 'Τιμές', hxHref('pricing')], ['studio', 'My Studio', hxHref('studio')]];

// Κέλυφος: ίδια μπάρα και υποσέλιδο με την αρχική — ο χρήστης δεν «αλλάζει εφαρμογή»
export function Shell({ children, active, cta = true }: PropsWithChildren<{ active?: string; cta?: boolean }>) {
  const [menu, setMenu] = useState(false);
  return (
    <div className="hx">
      <style dangerouslySetInnerHTML={{ __html: DS_CSS }} />
      <a href="#hx-main" className="hx-sr" onFocus={(e) => e.currentTarget.classList.remove('hx-sr')} onBlur={(e) => e.currentTarget.classList.add('hx-sr')}>Μετάβαση στο περιεχόμενο</a>
      <header className="hx-wrap" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingTop: 18, paddingBottom: 18 }}>
        <a href="/hyperadar" style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }} aria-label="Hyperadar — αρχική">
          <span aria-hidden style={{ display: 'flex', width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 8, background: T.neon, color: T.black, fontWeight: 900, fontSize: 18 }}>h</span>
          <span style={{ fontWeight: 700, fontSize: 18, letterSpacing: '-.01em' }}>hyperadar</span>
        </a>
        <nav className="hx-nav" aria-label="Κύρια πλοήγηση" style={{ display: 'none', gap: 24 }} data-desktop>
          {NAV.map(([k, l, h]) => <a key={k} href={h} aria-current={active === k ? 'page' : undefined}>{l}</a>)}
        </nav>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <a href="/simulator/signin" className="hx-tap" style={{ fontWeight: 600, fontSize: 14, whiteSpace: 'nowrap', padding: '10px 4px' }}>Σύνδεση</a>
          {cta && <a href="/simulator/signin?mode=up&next=/simulator" className="hx-btn hx-btn-neon hx-btn-sm" data-wide-only>Εγγραφή δωρεάν</a>}
          <button type="button" className="hx-btn hx-btn-quiet hx-btn-sm" data-mobile-only aria-expanded={menu} aria-controls="hx-menu" onClick={() => setMenu(!menu)}>Μενού</button>
        </div>
      </header>
      {menu && (
        <nav id="hx-menu" className="hx-wrap" aria-label="Κύρια πλοήγηση (κινητό)" style={{ paddingBottom: 12 }}>
          <div className="hx-card" style={{ display: 'grid', padding: 6 }}>
            {NAV.map(([k, l, h]) => <a key={k} href={h} aria-current={active === k ? 'page' : undefined} style={{ padding: '12px 14px', fontWeight: 600, borderRadius: 10, background: active === k ? T.panel : undefined }}>{l}</a>)}
            <a href="/simulator/signin?mode=up&next=/simulator" style={{ padding: '12px 14px', fontWeight: 700 }}>Εγγραφή δωρεάν</a>
          </div>
        </nav>
      )}
      <style dangerouslySetInnerHTML={{ __html: `@media(min-width:900px){.hx [data-desktop]{display:flex!important}.hx [data-mobile-only]{display:none!important}}@media(max-width:519px){.hx [data-wide-only]{display:none!important}}` }} />
      <div id="hx-main">{children}</div>
      <footer className="hx-wrap" style={{ marginTop: 72 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10, borderTop: `1px solid ${T.line}`, padding: '22px 0 40px', fontSize: 12.5, color: T.mut }}>
          <span>Research. Understand. Decide. — Προσομοιωμένη έρευνα με πραγματικά ιστορικά δεδομένα και τεχνητή νοημοσύνη</span>
          <span className="hx-foot" style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}><a href="mailto:info@viewscope.gr">info@viewscope.gr</a><a href={hxHref('pricing')}>Τιμές</a><a href="/hyperadar/terms">Όροι</a><a href="/hyperadar/privacy">Απόρρητο</a></span>
        </div>
      </footer>
    </div>
  );
}

export function Tag({ children, tone = 'stone' }: PropsWithChildren<{ tone?: 'neon' | 'olive' | 'plum' | 'clay' | 'stone' | 'ink' | 'bad' }>) {
  const m: Record<string, [string, string]> = { neon: [T.neon, T.black], olive: [T.oliveBg, T.olive], plum: [T.plumBg, T.plum], clay: [T.clayBg, T.clay], stone: [T.stoneBg, T.stone], ink: [T.black, '#fff'], bad: [T.badBg, T.bad] };
  return <span className="hx-tag" style={{ background: m[tone][0], color: m[tone][1] }}>{children}</span>;
}

const fmtV = (v: number, unit: string) => (unit === '%' ? pct(v) : `${v.toLocaleString('el-GR', { maximumFractionDigits: 2 })}${unit}`);
// Οριζόντιες μπάρες: η μεγαλύτερη τιμή τονίζεται, οι υπόλοιπες ουδέτερες· νούμερα με ελληνική υποδιαστολή
export function Bars({ rows, unit = '%', max, highlight = true, compact }: { rows: [string, number][]; unit?: string; max?: number; highlight?: boolean; compact?: boolean }) {
  const top = Math.max(...rows.map((r) => r[1]));
  // Ποσοστά: ΠΑΝΤΑ κοινή κλίμακα 0–100%, ώστε το μήκος να αντιστοιχεί στο ποσοστό. Άλλες μονάδες (€, $): σχετική κλίμακα.
  const scale = max ?? (unit === '%' ? 100 : Math.max(top, 1));
  return (
    <div role="list" style={{ display: 'grid', gap: compact ? 8 : 12 }}>
      {rows.map(([l, v], i) => {
        const lead = highlight && v === top;
        return (
          <div role="listitem" key={i} aria-label={`${l}: ${fmtV(v, unit)}`}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: compact ? 13.5 : 14.5, marginBottom: 5 }}>
              <span style={{ color: T.ink, fontWeight: lead ? 600 : 400 }}>{l}</span>
              <span className="hx-serif" style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{fmtV(v, unit)}</span>
            </div>
            <div style={{ height: compact ? 8 : 10, background: T.track, borderRadius: 99, overflow: 'hidden' }}>
              <div style={{ width: `${Math.max(0, Math.min(100, (v / scale) * 100))}%`, height: '100%', background: lead ? T.black : '#8E897E', borderRadius: 99 }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

// Θερμικός χάρτης με κλίμακα ελιάς (από την παλέτα της αρχικής) — το κείμενο αλλάζει χρώμα για αντίθεση.
// Η κλίμακα ξεκινά ΠΑΝΤΑ από το 0% (όχι από την ελάχιστη τιμή), ώστε μικρές διαφορές να μη φαίνονται μεγάλες.
export function heat(v: number, lo: number, hi: number) {
  const t = hi > lo ? Math.max(0, Math.min(1, (v - lo) / (hi - lo))) : 0.5;
  const a = [247, 249, 236], b = [60, 79, 18];
  const c = a.map((x, i) => Math.round(x + (b[i] - x) * Math.pow(t, 0.9)));
  return { bg: `rgb(${c[0]},${c[1]},${c[2]})`, fg: t > 0.55 ? '#fff' : T.ink };
}

export function HeatLegend({ max }: { max: number }) {
  const steps = [0, 0.25, 0.5, 0.75, 1];
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: T.mut, marginTop: 10 }} aria-label={`Κλίμακα χρώματος από 0% έως ${pct(max, 0)}`}>
      <span>0%</span>
      <span aria-hidden style={{ display: 'flex', borderRadius: 6, overflow: 'hidden' }}>{steps.map((x) => <span key={x} style={{ width: 28, height: 10, background: heat(x * max, 0, max).bg }} />)}</span>
      <span>{pct(max, 0)}</span>
    </div>
  );
}
export function Skeleton({ h = 16, w = '100%', r = 10 }: { h?: number; w?: number | string; r?: number }) {
  return <div className="hx-skel" aria-hidden style={{ height: h, width: w, borderRadius: r }} />;
}
export function Loading({ label = 'Φόρτωση…', lines = 3 }: { label?: string; lines?: number }) {
  return <div role="status" aria-live="polite" style={{ display: 'grid', gap: 10 }}><span className="hx-sr">{label}</span>{Array.from({ length: lines }).map((_, i) => <Skeleton key={i} h={i === 0 ? 22 : 14} w={i === 0 ? '45%' : `${90 - i * 12}%`} />)}</div>;
}
export function Empty({ title, children, action }: PropsWithChildren<{ title: string; action?: ReactNode }>) {
  return (
    <div className="hx-card" style={{ padding: '28px 24px', textAlign: 'center', borderStyle: 'dashed' }}>
      <p className="hx-h3" style={{ fontSize: 19 }}>{title}</p>
      {children && <div className="hx-small" style={{ maxWidth: 460, margin: '8px auto 0', fontSize: 14 }}>{children}</div>}
      {action && <div style={{ marginTop: 16 }}>{action}</div>}
    </div>
  );
}
export function Notice({ tone = 'info', title, children, action }: PropsWithChildren<{ tone?: 'info' | 'warn' | 'bad' | 'ok'; title?: string; action?: ReactNode }>) {
  const m = { info: [T.panel, T.ink], warn: [T.clayBg, T.clay], bad: [T.badBg, T.bad], ok: [T.oliveBg, T.olive] }[tone];
  return (
    <div role={tone === 'bad' ? 'alert' : 'status'} style={{ background: m[0], color: m[1], borderRadius: 16, padding: '14px 18px', display: 'flex', gap: 14, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
      <div style={{ minWidth: 0, flex: '1 1 280px' }}>{title && <p style={{ fontWeight: 700, margin: 0 }}>{title}</p>}<div style={{ fontSize: 14, color: tone === 'info' ? T.mut : m[1] }}>{children}</div></div>
      {action}
    </div>
  );
}
// Σήμανση ενδεικτικών δεδομένων — εμφανίζεται πάντα πάνω από fixtures, ώστε να μη μπερδεύονται με πραγματικά
export function FixtureBanner({ children }: PropsWithChildren) {
  return (
    <div role="note" style={{ background: T.black, color: '#fff', borderRadius: 16, padding: '12px 16px', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
      <span className="hx-tag" style={{ background: T.neon, color: T.black }}>Ενδεικτικά δεδομένα</span>
      <span style={{ fontSize: 14, color: '#E6E2D8' }}>{children}</span>
    </div>
  );
}
export function Stat({ label, value, note, tone }: { label: string; value: ReactNode; note?: ReactNode; tone?: 'olive' | 'plum' | 'clay' | 'stone' }) {
  const m = tone ? { olive: [T.oliveBg, T.olive], plum: [T.plumBg, T.plum], clay: [T.clayBg, T.clay], stone: [T.stoneBg, T.stone] }[tone] : ['#fff', T.ink];
  return (
    <div style={{ background: m[0], color: m[1], borderRadius: 16, padding: '16px 18px', border: tone ? undefined : `1px solid ${T.line}`, minWidth: 0 }}>
      <p style={{ fontSize: 12.5, margin: 0, opacity: tone ? 1 : 0.75, color: tone ? m[1] : T.mut, fontWeight: 600 }}>{label}</p>
      <p className="hx-serif" style={{ fontSize: 30, fontWeight: 700, margin: '10px 0 0', lineHeight: 1.1, fontVariantNumeric: 'tabular-nums' }}>{value}</p>
      {note && <p style={{ fontSize: 12.5, margin: '6px 0 0', color: tone ? m[1] : T.mut, opacity: tone ? 0.85 : 1 }}>{note}</p>}
    </div>
  );
}
