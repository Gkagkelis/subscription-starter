'use client';
// HYPERADAR 2027 — Admin & Analytics (Φάση 7). Μόνο admin (έλεγχος στο backend). Κάθε αλλαγή → audit log.
import { useEffect, useState } from 'react';

const NEON = '#D9F21C', INK = '#1F1E1B', MUT = '#6B675F', LINE = '#E8E3D9', PAPER = '#FBFAF7';
type Tab = 'overview' | 'catalog' | 'customers' | 'credits' | 'ai' | 'models' | 'queue' | 'infra' | 'flags' | 'alerts' | 'audit' | 'settings';
const TABS: [Tab, string][] = [['overview', 'Επισκόπηση'], ['catalog', 'Πακέτα & τιμές'], ['customers', 'Πελάτες & συνδρομές'], ['credits', 'Credits'], ['ai', 'Κόστος AI'], ['models', 'Μοντέλα & fallbacks'], ['queue', 'Research Queue'], ['infra', 'Υποδομή & χώρος'], ['flags', 'Feature flags'], ['alerts', 'Σφάλματα & ειδοποιήσεις'], ['audit', 'Ιστορικό αλλαγών'], ['settings', 'Ρυθμίσεις & όρια']];
const KV = ({ o }: { o: Record<string, any> | null | undefined }) => !o || !Object.keys(o).length ? <p style={{ color: MUT }}>—</p> : (
  <table style={{ borderCollapse: 'collapse', fontSize: 13.5, width: '100%' }}><tbody>{Object.entries(o).map(([k, v]) => <tr key={k}><th scope="row" style={{ textAlign: 'left', fontWeight: 500, padding: '6px 8px', borderBottom: `1px solid ${LINE}` }}>{k}</th><td style={{ padding: '6px 8px', borderBottom: `1px solid ${LINE}` }}>{typeof v === 'object' ? JSON.stringify(v) : String(v)}</td></tr>)}</tbody></table>);
const Card = ({ t, v, s }: { t: string; v: any; s?: string }) => <div style={{ background: '#fff', border: `1px solid ${LINE}`, borderRadius: 14, padding: 14 }}><div style={{ fontSize: 12, color: MUT }}>{t}</div><div style={{ fontSize: 24, fontWeight: 700 }}>{v ?? '—'}</div>{s && <div style={{ fontSize: 12, color: MUT }}>{s}</div>}</div>;
const post = (url: string, body: any) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
const mb = (b?: number) => (b == null ? '—' : `${(b / 1048576).toFixed(1)} MB`);

export default function Admin2027() {
  const [tab, setTab] = useState<Tab>('overview');
  const [d, setD] = useState<any>(null); const [m, setM] = useState<any>(null); const [msg, setMsg] = useState('');
  const [cfg, setCfg] = useState('{}'); const [setKey, setSetKey] = useState('launch_date'); const [setVal, setSetVal] = useState('');
  const [adj, setAdj] = useState({ account: '', bucket: 'month', delta: '', note: '' });
  const load = () => { fetch('/api/hyperadar/admin2027', { cache: 'no-store' }).then((r) => r.json()).then(setD); fetch('/api/hyperadar/models', { cache: 'no-store' }).then((r) => r.json()).then(setM); };
  useEffect(load, []);
  if (d?.error === 'forbidden') return <main style={{ padding: 40 }}>Μόνο για διαχειριστές.</main>;
  const o = d?.overview ?? {};
  return (
    <main style={{ background: PAPER, color: INK, minHeight: '100vh', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <style dangerouslySetInnerHTML={{ __html: `.a-w{max-width:1200px;margin:0 auto;padding:24px 20px 60px}.a-g{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(190px,1fr))}
      .a-t{border:1px solid ${LINE};background:#fff;border-radius:999px;padding:7px 12px;cursor:pointer;font-size:13px}.a-t[aria-selected="true"]{background:${INK};color:#fff}
      .a-p{background:#fff;border:1px solid ${LINE};border-radius:14px;padding:16px;margin-top:12px}.a-in{border:1px solid ${LINE};border-radius:8px;padding:8px;font-size:13px}
      .a-b{background:${INK};color:#fff;border:0;border-radius:8px;padding:8px 12px;cursor:pointer}.a-t:focus-visible,.a-b:focus-visible,.a-in:focus-visible{outline:3px solid ${NEON}}` }} />
      <div className="a-w">
        <h1 style={{ margin: '0 0 4px' }}>Hyperadar 2027 — Admin</h1>
        <p style={{ color: MUT, margin: '0 0 14px', fontSize: 13 }}>Περιβάλλον: {d?.env?.vercel ?? '…'} · Polar: {d?.env?.polar ?? '…'} · Μοντέλα: {d?.models?.mode ?? '…'} · Βάση 2027: {d ? (d.db_ready ? 'ενεργή' : 'όχι ακόμη (flags κλειστά)') : '…'}</p>
        <div role="tablist" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className="a-t" onClick={() => setTab(k)}>{l}</button>)}</div>
        {msg && <p role="status" style={{ background: `${NEON}55`, padding: '8px 12px', borderRadius: 8 }}>{msg}</p>}

        {tab === 'overview' && <div className="a-p"><div className="a-g">
          <Card t="Λογαριασμοί" v={o.accounts} /><Card t="Ενεργές συνδρομές" v={o.active_subscriptions} s={`λήγουν: ${o.cancel_at_period_end ?? 0} · εκκρεμεί πληρωμή: ${o.past_due ?? 0}`} />
          <Card t="Προπληρωμένα (30 ημ.)" v={o.prepaid_30d} s={`επαναλαμβανόμενοι: ${o.repeat_buyers ?? 0}`} /><Card t="Λήξεις (7 ημ.)" v={o.expiring_7d} />
          <Card t="Επιστροφές πιστώσεων (30 ημ.)" v={o.refunds_30d} /><Card t="Ουρά" v={o.queue ? `${o.queue.running}/${o.queue.queued}` : '—'} s="σε εκτέλεση / σε αναμονή" />
          <Card t="Ανοιχτές ειδοποιήσεις πληρωμών" v={o.billing_alerts_open} /><Card t="Μέγεθος βάσης" v={mb(o.db_bytes)} />
        </div>{!d?.db_ready && <p style={{ color: MUT }}>Τα στοιχεία εμφανίζονται όταν εφαρμοστούν οι migrations 002–011 και ανοίξει το HYPERADAR_LEDGER.</p>}</div>}

        {tab === 'catalog' && <div className="a-p">
          <p style={{ fontSize: 13, color: MUT }}>Κατάλογος {d?.catalog?.version} · {d?.catalog?.products} προϊόντα Polar · Οι τιμές αλλάζουν ΜΟΝΟ με νέα έκδοση καταλόγου → έλεγχο συμφωνίας με το Polar → δημοσίευση (ποτέ απευθείας σε ενεργές χρεώσεις).</p>
          <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 13.5 }}><thead><tr>{['Πακέτο', 'Οικογένεια', 'Τιμές (με ΦΠΑ)', 'Καθαρά/μονάδα*', 'Credits/μήνα', 'Τύποι'].map((h) => <th key={h} style={{ textAlign: 'left', padding: 6, borderBottom: `1px solid ${LINE}` }}>{h}</th>)}</tr></thead>
            <tbody>{(d?.catalog?.plans ?? []).map((p: any) => <tr key={p.id}><td style={{ padding: 6 }}>{p.name}</td><td>{p.family}</td><td>{Object.entries(p.prices).map(([k, v]) => `${k}: ${v}€`).join(' · ') || 'κατόπιν συμφωνίας'}</td><td>{p.net_eur != null ? `${p.net_eur}€` : '—'}</td><td>{p.credits_month ?? '—'}</td><td>{p.types.join(', ')}</td></tr>)}</tbody></table>
          <p style={{ fontSize: 12, color: MUT }}>* εκτίμηση: τιμή ÷ 1,24 − προμήθεια Polar 5% (+0,5% συνδρομές) − 0,50$. Το περιθώριο συνεισφοράς ανά πακέτο = καθαρά − πραγματικό κόστος AI (καρτέλα «Κόστος AI»).</p>
          <p>Προβλήματα καταλόγου: {(d?.catalog?.issues ?? []).length ? d.catalog.issues.join(' · ') : 'κανένα'}</p>
          <button className="a-b" onClick={() => post('/api/hyperadar/billing', { action: 'check' }).then((r) => setMsg(r.error ? `Polar: ${r.error}` : r.ok ? 'Κατάλογος ↔ Polar: πλήρης συμφωνία.' : `Διαφορές: ${r.issues.map((i: any) => `${i.key}: ${i.issue}`).join(' · ')}`))}>Έλεγχος συμφωνίας με Polar (sandbox)</button>
        </div>}

        {tab === 'customers' && <div className="a-p"><h3>Δικαιώματα ανά πακέτο:κατάσταση</h3><KV o={o.entitlements} /><h3>Γεγονότα πληρωμών (7 ημέρες)</h3><KV o={o.billing_events_7d} /></div>}
        {tab === 'credits' && <div className="a-p"><h3>Αχρησιμοποίητα υπόλοιπα (σε ισχύ)</h3><KV o={o.unused_credits} />
          <h3>Χειροκίνητη διόρθωση (με αιτιολογία, audit log, ποτέ κάτω από 0)</h3>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <input className="a-in" placeholder="λογαριασμός (uuid)" value={adj.account} onChange={(e) => setAdj({ ...adj, account: e.target.value })} />
            <select className="a-in" value={adj.bucket} onChange={(e) => setAdj({ ...adj, bucket: e.target.value })}><option value="month">μηνιαία</option><option value="extra">extra</option><option value="advisor">Advisor/Personas</option></select>
            <input className="a-in" placeholder="±μεταβολή" value={adj.delta} onChange={(e) => setAdj({ ...adj, delta: e.target.value })} style={{ width: 100 }} />
            <input className="a-in" placeholder="αιτιολογία" value={adj.note} onChange={(e) => setAdj({ ...adj, note: e.target.value })} style={{ minWidth: 220 }} />
            <button className="a-b" onClick={() => post('/api/hyperadar/admin2027', { action: 'credit_adjust', ...adj, delta: Number(adj.delta), idem: crypto.randomUUID() }).then((r) => { setMsg(r.error ? (r.message ?? r.error) : 'Καταχωρήθηκε.'); load(); })}>Καταχώρηση</button>
          </div></div>}
        {tab === 'ai' && <div className="a-p"><h3>Κόστος AI ανά λειτουργία (30 ημ., $)</h3><KV o={o.ai_cost_30d} /><h3>Ανά πακέτο (30 ημ., $)</h3><KV o={o.ai_cost_by_plan_30d} /><h3>Μέσο κόστος έρευνας ανά τύπο ($)</h3><KV o={o.ai_cost_by_type_30d} /><h3>Μοντέλο που χρησιμοποιήθηκε πραγματικά (κλήσεις)</h3><KV o={o.models_30d} /><p>Αποτυχημένες κλήσεις AI (30 ημ.): {o.ai_failed_30d ?? '—'}</p></div>}

        {tab === 'models' && <div className="a-p">
          <p style={{ fontSize: 13, color: MUT }}>Σύνολο: <b>{m?.mode}</b> · ενεργή έκδοση ρυθμίσεων: {m?.active?.version ?? 0} {m?.active?.valid === false ? `(μη έγκυρη: ${m.active.errors.join('; ')})` : ''} · τιμές ελέγχθηκαν {m?.price_checked} · {m?.anthropic?.note}</p>
          {(d?.models?.deprecations ?? []).length > 0 && <p role="alert" style={{ background: '#fde8e8', padding: 8, borderRadius: 8 }}>Αποσύρσεις: {d.models.deprecations.map((r: any) => `${r.label}: ${r.effective} (${r.shutdown}, ${r.days_left} ημ.)`).join(' · ')}</p>}
          <div style={{ overflowX: 'auto' }}><table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 13 }}><thead><tr>{['Λειτουργία', 'Αλυσίδα (σε χρήση)', 'Effort', 'Max tokens', 'Max $/κλήση', 'Retries', 'Ενεργή', 'Σήμερα (live)'].map((h) => <th key={h} style={{ textAlign: 'left', padding: 6, borderBottom: `1px solid ${LINE}` }}>{h}</th>)}</tr></thead>
            <tbody>{(m?.functions ?? []).map((f: any) => <tr key={f.fn}><td style={{ padding: 6 }}>{f.label}</td><td>{f.chain.join(' → ') || <b style={{ color: '#b00' }}>{f.error}</b>}</td><td>{f.profile.effort ?? '—'}</td><td>{f.profile.max_tokens ?? 'κλήσης'}</td><td>{f.profile.max_cost_usd}</td><td>{f.profile.retries}</td><td>{f.profile.enabled ? '✓' : '✗'}</td><td style={{ color: MUT }}>{f.legacy}</td></tr>)}</tbody></table></div>
          <h3>Αλλαγή (JSON ανά λειτουργία — επικύρωση στον server, νέα έκδοση, audit log)</h3>
          <textarea className="a-in" rows={5} style={{ width: '100%', fontFamily: 'monospace' }} value={cfg} onChange={(e) => setCfg(e.target.value)} aria-label="Ρυθμίσεις μοντέλων (JSON)" />
          <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
            {(['validate', 'set'] as const).map((a) => <button key={a} className="a-b" onClick={() => { let c: any; try { c = JSON.parse(cfg); } catch { setMsg('Μη έγκυρο JSON'); return; } post('/api/hyperadar/models', { action: a, config: c, note: 'admin' }).then((r) => { setMsg(r.ok ? (a === 'set' ? `Αποθηκεύτηκε (έκδοση ${r.version}).` : 'Έγκυρο.') : `Λάθη: ${(r.errors ?? [r.error]).join(' · ')}`); if (a === 'set') load(); }); }}>{a === 'validate' ? 'Έλεγχος' : 'Αποθήκευση'}</button>)}
          </div>
          <h3>Ιστορικό εκδόσεων</h3>
          {(m?.history ?? []).map((h: any) => <div key={h.version} style={{ fontSize: 13, padding: '4px 0', borderBottom: `1px solid ${LINE}` }}>#{h.version} {h.active ? '(ενεργή)' : ''} · {new Date(h.created_at).toLocaleString('el-GR')} · {h.note ?? ''} <button className="a-t" onClick={() => post('/api/hyperadar/models', { action: 'rollback', version: h.version }).then((r) => { setMsg(r.ok ? `Επαναφορά στην #${h.version}.` : (r.errors ?? [r.error]).join(' · ')); load(); })}>Επαναφορά</button></div>)}
          <button className="a-t" style={{ marginTop: 8 }} onClick={() => post('/api/hyperadar/models', { action: 'rollback', version: 0 }).then((r) => { setMsg(r.ok ? 'Επαναφορά στις προεπιλογές του κώδικα.' : r.error); load(); })}>Επαναφορά στις προεπιλογές</button>
        </div>}

        {tab === 'queue' && <div className="a-p"><h3>Κατάσταση</h3><KV o={o.queue} /><h3>Ρυθμίσεις</h3><KV o={o.queue_settings} /><p style={{ fontSize: 12, color: MUT }}>Αλλαγή ορίων από «Ρυθμίσεις & όρια» (κλειδί queue). Αρχική εγκεκριμένη ρύθμιση: 8 ταυτόχρονες· η τελική μετά τις δοκιμές αντοχής.</p></div>}
        {tab === 'infra' && <div className="a-p"><Card t="Μέγεθος βάσης" v={mb(o.db_bytes)} s="Supabase Free: όριο 500 MB" /><h3>Μεγαλύτεροι πίνακες Hyperadar</h3><KV o={o.tables ? Object.fromEntries(Object.entries(o.tables).map(([k, v]) => [k, mb(v as number)])) : null} /></div>}
        {tab === 'flags' && <div className="a-p"><p style={{ fontSize: 13, color: MUT }}>Τα flags αλλάζουν από τις μεταβλητές του Vercel (ανά περιβάλλον). Εδώ φαίνεται η τρέχουσα κατάσταση.</p><KV o={d?.flags} /></div>}
        {tab === 'alerts' && <div className="a-p">{(d?.alerts ?? []).length === 0 ? <p>Καμία ανοιχτή ειδοποίηση.</p> : d.alerts.map((a: any) => <div key={a.id} style={{ fontSize: 13.5, padding: '6px 0', borderBottom: `1px solid ${LINE}` }}>#{a.id} · {a.kind} · {a.ref ?? ''} · {new Date(a.created_at).toLocaleString('el-GR')} <button className="a-t" onClick={() => post('/api/hyperadar/admin2027', { action: 'alert_resolve', id: a.id }).then(() => load())}>Επιλύθηκε</button></div>)}</div>}
        {tab === 'audit' && <div className="a-p">{(d?.audit ?? []).map((a: any) => <div key={a.id} style={{ fontSize: 12.5, padding: '5px 0', borderBottom: `1px solid ${LINE}` }}>{new Date(a.created_at).toLocaleString('el-GR')} · <b>{a.action}</b> · {a.entity}:{a.entity_id} · {a.actor_user_id ?? 'σύστημα'}</div>)}</div>}
        {tab === 'settings' && <div className="a-p">
          <p style={{ fontSize: 13, color: MUT }}>Επιτρεπτά: launch_date (ISO ημερομηνία) · queue · corporate_limits · personas · retention · web_searches · one_offer. Κάθε αλλαγή καταγράφεται (πριν/μετά).</p>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <select className="a-in" value={setKey} onChange={(e) => setSetKey(e.target.value)}>{['launch_date', 'queue', 'corporate_limits', 'personas', 'retention', 'web_searches', 'one_offer'].map((k) => <option key={k}>{k}</option>)}</select>
            <input className="a-in" style={{ minWidth: 360 }} placeholder='τιμή (JSON, π.χ. "2027-03-01" ή {"global_max_running":8})' value={setVal} onChange={(e) => setSetVal(e.target.value)} />
            <button className="a-b" onClick={() => { let v: any; try { v = JSON.parse(setVal); } catch { setMsg('Μη έγκυρο JSON'); return; } post('/api/hyperadar/admin2027', { action: 'setting', key: setKey, value: v }).then((r) => { setMsg(r.ok ? 'Αποθηκεύτηκε.' : r.error); load(); }); }}>Αποθήκευση</button>
          </div></div>}
      </div>
    </main>
  );
}
