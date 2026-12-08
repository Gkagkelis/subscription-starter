'use client';
// HYPERADAR 2027 — Κέντρο διοίκησης (Φάση 7). Πραγματικά δεδομένα: μόνο admin (έλεγχος στο backend), κάθε αλλαγή → audit log.
// ?preview=1: ΕΝΔΕΙΚΤΙΚΑ δεδομένα για οπτικό έλεγχο — μόνο εκτός παραγωγής, χωρίς καμία κλήση API, χωρίς δυνατότητα αλλαγών.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { CATALOG, type PlanId } from '@/lib/hyperadar/plans2027';
import { ALL_FNS, FN_LABEL, DEFAULTS_V2, MODEL_INFO } from '@/lib/hyperadar/models';
import { ADMIN_FIXTURE } from '@/lib/hyperadar/fixtures2027';
import { Shell, Tag, Notice, Empty, Loading, FixtureBanner, Stat, Bars, T, eur, num } from '@/components/hyperadar/ds2027';

type Sec = 'overview' | 'products' | 'ai' | 'system';
const SECTIONS: [Sec, string, string, [string, string][]][] = [
  ['overview', 'Επισκόπηση επιχείρησης', 'Πελάτες, πωλήσεις, συνδρομές και οικονομική εικόνα', [['kpi', 'Βασικοί δείκτες'], ['sales', 'Πωλήσεις ανά πακέτο'], ['margin', 'Περιθώριο συνεισφοράς'], ['attention', 'Χρειάζονται την προσοχή σου']]],
  ['products', 'Πακέτα & πελάτες', 'Πακέτα, τιμές, δικαιώματα, credits και λογαριασμοί', [['catalog', 'Κατάλογος & τιμές'], ['customers', 'Πελάτες & συνδρομές'], ['credits', 'Credits']]],
  ['ai', 'AI & λειτουργία ερευνών', 'Κόστος, μοντέλα, εφεδρικά, ποιότητα και ουρά ερευνών', [['cost', 'Κόστος AI'], ['types', 'Κόστος ανά τύπο έρευνας'], ['models', 'Μοντέλα & εφεδρικά'], ['queue', 'Ουρά ερευνών']]],
  ['system', 'Διαχείριση συστήματος', 'Υποδομή, χώρος, flags, ειδοποιήσεις, σφάλματα και ιστορικό', [['infra', 'Υποδομή & χώρος'], ['flags', 'Λειτουργίες (flags)'], ['alerts', 'Ειδοποιήσεις & σφάλματα'], ['settings', 'Ρυθμίσεις & όρια'], ['audit', 'Ιστορικό αλλαγών']]]
];
const post = (url: string, body: any) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
const net = (price: number, sub: boolean) => Math.round((price / 1.24 - price * (sub ? 0.055 : 0.05) - 0.47) * 100) / 100;
const usd = (n?: number | null) => (n == null ? '—' : `${n.toLocaleString('el-GR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}$`);
const mb = (b?: number) => (b == null ? '—' : `${(b / 1048576).toLocaleString('el-GR', { maximumFractionDigits: 1 })} MB`);
const objRows = (o: any): [string, number][] => (o && typeof o === 'object' ? Object.entries(o).map(([k, v]) => [k, Number(v) || 0] as [string, number]).sort((a, b) => b[1] - a[1]) : []);

export default function Admin2027({ preview, fixturesAllowed }: { preview?: boolean; fixturesAllowed?: boolean }) {
  const fx = Boolean(fixturesAllowed && preview);
  const [sec, setSec] = useState<Sec>('overview');
  const [d, setD] = useState<any>(null); const [m, setM] = useState<any>(null); const [state, setState] = useState<'loading' | 'ready' | 'forbidden' | 'error'>(fx ? 'ready' : 'loading');
  const [msg, setMsg] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const load = () => {
    if (fx) return;
    Promise.all([fetch('/api/hyperadar/admin2027', { cache: 'no-store' }).then(async (r) => ({ s: r.status, j: await r.json().catch(() => null) })), fetch('/api/hyperadar/models', { cache: 'no-store' }).then((r) => r.json()).catch(() => null)])
      .then(([a, mm]) => { if (a.s === 403 || a.s === 401) return setState('forbidden'); if (a.s !== 200) return setState('error'); setD(a.j); setM(mm); setState('ready'); })
      .catch(() => setState('error'));
  };
  useEffect(load, [fx]);
  const cur = SECTIONS.find((s) => s[0] === sec)!;

  return (
    <Shell active="" cta={false}>
      <style dangerouslySetInnerHTML={{ __html: ACSS }} />
      <div className="hx-wrap" style={{ paddingTop: 8, maxWidth: 1240 }}>
        {fixturesAllowed && (
          <div style={{ display: 'grid', gap: 10, marginBottom: 20 }}>
            <FixtureBanner>{fx ? 'Η εικόνα αυτή ΔΕΝ είναι η πραγματική οικονομική ή λειτουργική κατάσταση της επιχείρησης. Όλες οι αλλαγές είναι απενεργοποιημένες.' : 'Στην προεπισκόπηση μπορείς να δεις όλες τις ενότητες με ενδεικτικά δεδομένα.'}</FixtureBanner>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}><a className={`hx-btn hx-btn-sm ${fx ? 'hx-btn-ink' : 'hx-btn-quiet'}`} href="?preview=1">Ενδεικτικά δεδομένα</a><a className={`hx-btn hx-btn-sm ${!fx ? 'hx-btn-ink' : 'hx-btn-quiet'}`} href="?">Πραγματικά δεδομένα</a></div>
          </div>
        )}
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 16, flexWrap: 'wrap', marginBottom: 22 }}>
          <div><p className="hx-label">Hyperadar · Διαχείριση</p><h1 className="hx-h2" style={{ fontSize: 'clamp(30px,4vw,40px)', marginTop: 6 }}>Κέντρο διοίκησης</h1></div>
          {!fx && d && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}><Tag tone={d.env?.vercel === 'production' ? 'bad' : 'stone'}>Περιβάλλον: {d.env?.vercel === 'production' ? 'παραγωγή' : d.env?.vercel === 'preview' ? 'προεπισκόπηση' : 'τοπικό'}</Tag><Tag tone={d.env?.polar === 'production' ? 'bad' : 'olive'}>Polar: {d.env?.polar === 'production' ? 'πραγματικές πληρωμές' : 'δοκιμές'}</Tag><Tag>Μοντέλα: {d.models?.mode === 'v2' ? 'νέα (GPT-6)' : 'σημερινά'}</Tag></div>}
          {fx && <Tag>{ADMIN_FIXTURE.period}</Tag>}
        </header>
        {state === 'loading' && <div className="hx-card" style={{ padding: 28 }}><Loading label="Φόρτωση κέντρου διοίκησης…" lines={5} /></div>}
        {state === 'forbidden' && <Empty title="Μόνο για διαχειριστές" action={<a className="hx-btn hx-btn-ink" href="/simulator/signin?next=/simulator/admin-2027">Σύνδεση ως διαχειριστής</a>}>Συνδέσου με τον λογαριασμό διαχειριστή για να δεις τα στοιχεία της επιχείρησης.{fixturesAllowed ? ' Στην προεπισκόπηση μπορείς να δεις τη διάταξη με ενδεικτικά δεδομένα.' : ''}</Empty>}
        {state === 'error' && <Notice tone="bad" title="Τα στοιχεία δεν φόρτωσαν" action={<button type="button" className="hx-btn hx-btn-ink hx-btn-sm" onClick={load}>Δοκίμασε ξανά</button>}>Καμία ρύθμιση δεν άλλαξε. Αν το πρόβλημα συνεχιστεί, έλεγξε τα runtime logs του Vercel.</Notice>}
        {state === 'ready' && (
          <div className="a-layout">
            <nav className="a-side" aria-label="Ενότητες διαχείρισης">
              {SECTIONS.map(([k, l, sub]) => <button key={k} type="button" aria-current={sec === k ? 'page' : undefined} onClick={() => setSec(k)}><span className="a-sl">{l}</span><span className="a-ss">{sub}</span></button>)}
            </nav>
            <main style={{ minWidth: 0 }}>
              <div style={{ marginBottom: 18 }}><h2 className="hx-h3" style={{ fontSize: 24 }}>{cur[1]}</h2><div className="a-jump">{cur[3].map(([id, l]) => <a key={id} href={`#a-${id}`}>{l}</a>)}</div></div>
              {msg && <div style={{ marginBottom: 14 }}><Notice tone={msg.tone === 'ok' ? 'ok' : 'bad'}>{msg.text}</Notice></div>}
              {sec === 'overview' && <Overview fx={fx} d={d} />}
              {sec === 'products' && <Products fx={fx} d={d} setMsg={setMsg} reload={load} />}
              {sec === 'ai' && <Ai fx={fx} d={d} m={m} setMsg={setMsg} reload={load} />}
              {sec === 'system' && <System fx={fx} d={d} setMsg={setMsg} reload={load} />}
            </main>
          </div>
        )}
      </div>
    </Shell>
  );
}

function Block({ id, title, note, children, action }: { id: string; title: string; note?: ReactNode; children: ReactNode; action?: ReactNode }) {
  return (
    <section id={`a-${id}`} className="hx-card a-block" aria-labelledby={`a-${id}-t`}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start', flexWrap: 'wrap', marginBottom: 14 }}><div><h3 id={`a-${id}-t`} style={{ fontWeight: 700, fontSize: 16.5 }}>{title}</h3>{note && <p className="hx-small" style={{ marginTop: 3 }}>{note}</p>}</div>{action}</div>
      {children}
    </section>
  );
}
const NotConnected = ({ children }: { children: ReactNode }) => <div className="a-nc"><p style={{ fontWeight: 600 }}>Δεν υπάρχουν ακόμη πραγματικά στοιχεία</p><p className="hx-small" style={{ marginTop: 4 }}>{children}</p></div>;
const DB_NOTE = 'Εμφανίζονται όταν εφαρμοστούν οι migrations 002–012 και ανοίξει το HYPERADAR_LEDGER (Φάση 9, με έγκρισή σου).';

// Επιβεβαίωση: πριν από κάθε σημαντική αλλαγή εμφανίζεται ΤΙ θα αλλάξει
function Confirm({ rows, onYes, onNo, busy }: { rows: [string, string][]; onYes: () => void; onNo: () => void; busy?: boolean }) {
  return (
    <div className="a-confirm" role="group" aria-label="Επιβεβαίωση αλλαγής">
      <p style={{ fontWeight: 700 }}>Θα γίνει η εξής αλλαγή:</p>
      <dl style={{ margin: '8px 0 0', display: 'grid', gap: 4 }}>{rows.map(([k, v]) => <div key={k} style={{ display: 'flex', gap: 8, fontSize: 14 }}><dt style={{ color: T.mut, minWidth: 130 }}>{k}</dt><dd style={{ margin: 0, fontWeight: 600, wordBreak: 'break-word' }}>{v}</dd></div>)}</dl>
      <p className="hx-small" style={{ marginTop: 8 }}>Καταγράφεται στο ιστορικό αλλαγών (πριν/μετά, ποιος, πότε).</p>
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}><button type="button" className="hx-btn hx-btn-ink hx-btn-sm" onClick={onYes} disabled={busy}>{busy ? 'Αποθήκευση…' : 'Επιβεβαίωση αλλαγής'}</button><button type="button" className="hx-btn hx-btn-quiet hx-btn-sm" onClick={onNo}>Ακύρωση</button></div>
    </div>
  );
}
const FxLocked = () => <p className="hx-small" style={{ marginTop: 10 }}>Στην προεπισκόπηση με ενδεικτικά δεδομένα οι αλλαγές είναι απενεργοποιημένες.</p>;

function Overview({ fx, d }: { fx: boolean; d: any }) {
  const o = d?.overview ?? {}; const F = ADMIN_FIXTURE;
  const sales = fx ? F.sales : null;
  return (
    <div className="a-stack">
      <section id="a-kpi" className="a-kpis" aria-label="Βασικοί δείκτες">
        {fx ? <>
          <Stat tone="stone" label="Πελάτες" value={num(F.customers.total)} note={`${F.customers.new30} νέοι · ${F.customers.churn30} αποχωρήσεις`} />
          <Stat tone="olive" label="Πληρώνοντες" value={num(F.customers.paying)} note={`${Math.round((F.customers.paying / F.customers.total) * 100)}% των λογαριασμών`} />
          <Stat tone="plum" label="Έσοδα 30 ημερών" value={eur(F.revenue.gross30)} note={`καθαρά ${eur(F.revenue.net30)} μετά ΦΠΑ & Polar`} />
          <Stat tone="clay" label="Μηνιαία επαναλαμβανόμενα" value={eur(F.revenue.mrr)} note="από ενεργές συνδρομές" />
        </> : <>
          <Stat tone="stone" label="Λογαριασμοί" value={num(o.accounts)} note={o.accounts == null ? 'όχι ακόμη' : undefined} />
          <Stat tone="olive" label="Ενεργές συνδρομές" value={num(o.active_subscriptions)} note={o.active_subscriptions != null ? `${o.cancel_at_period_end ?? 0} λήγουν · ${o.past_due ?? 0} σε εκκρεμότητα` : 'όχι ακόμη'} />
          <Stat tone="plum" label="Προπληρωμένα 30 ημερών" value={num(o.prepaid_30d)} note={o.prepaid_30d != null ? `${o.repeat_buyers ?? 0} επαναλαμβανόμενοι αγοραστές` : 'όχι ακόμη'} />
          <Stat tone="clay" label="Κόστος AI 30 ημερών" value={usd(objRows(o.ai_cost_30d).reduce((s, r) => s + r[1], 0) || null)} note="μετρημένο, από τις κλήσεις" />
        </>}
      </section>
      {!fx && !d?.db_ready && <Notice title="Η βάση του νέου Hyperadar δεν είναι ακόμη ενεργή">{DB_NOTE}</Notice>}
      <Block id="sales" title="Πωλήσεις ανά πακέτο" note={fx ? 'Αριθμός αγορών και ακαθάριστα έσοδα με ΦΠΑ' : 'Από τα γεγονότα πληρωμών του Polar'}>
        {sales ? <div className="a-two"><Bars rows={sales.map((s) => [`${s.plan} · ${s.n} αγορές`, s.gross] as [string, number])} unit="€" /><div className="a-mini">
          <p className="hx-label">Προπληρωμένα / συνδρομές</p>
          <p className="hx-serif" style={{ fontSize: 28, fontWeight: 700, marginTop: 6 }}>{eur(F.revenue.prepaid30)} / {eur(F.revenue.gross30 - F.revenue.prepaid30)}</p>
          <p className="hx-small" style={{ marginTop: 6 }}>Explore και Pro είναι τα προτεινόμενα πακέτα της σελίδας τιμών· η σειρά εδώ προκύπτει μόνο από τις πωλήσεις.</p></div></div>
          : <NotConnected>Τα έσοδα διαβάζονται από το Polar. Η σύνδεση ενεργοποιείται μαζί με τις πληρωμές (σήμερα: μόνο δοκιμαστικό περιβάλλον, χωρίς κλειδιά).</NotConnected>}
      </Block>
      <Block id="margin" title="Περιθώριο συνεισφοράς ανά πακέτο" note="Καθαρά έσοδα (τιμή ÷ 1,24 − προμήθεια Polar) μείον το μέσο πραγματικό κόστος AI ανά πελάτη">
        <div className="hx-scroll"><table className="hx-table"><thead><tr><th scope="col">Πακέτο</th><th scope="col">Καθαρά / μήνα</th><th scope="col">Κόστος AI / πελάτη</th><th scope="col">Περιθώριο</th></tr></thead>
          <tbody>{(fx ? F.margin : (['explore', 'growth', 'starter', 'pro', 'business'] as PlanId[]).map((id) => ({ plan: CATALOG[id].name, net: net(CATALOG[id].prices.once ?? CATALOG[id].prices.month ?? 0, CATALOG[id].family === 'subscription'), ai: (o.ai_cost_by_plan_30d ?? {})[id] ?? null }))).map((r: any) => {
            const mg = r.ai == null ? null : Math.round(((r.net - r.ai) / r.net) * 100);
            return <tr key={r.plan}><th scope="row">{r.plan}</th><td>{eur(r.net, 2)}</td><td>{r.ai == null ? <span className="hx-small">όχι ακόμη</span> : usd(r.ai)}</td><td>{mg == null ? '—' : <Tag tone={mg >= 80 ? 'olive' : mg >= 65 ? 'clay' : 'bad'}>{mg}%</Tag>}</td></tr>;
          })}</tbody></table></div>
      </Block>
      <Block id="attention" title="Χρειάζονται την προσοχή σου">
        {fx ? <div className="a-stack" style={{ gap: 10 }}>{F.alerts.map((a) => <Notice key={a.title} tone={a.tone === 'info' ? 'info' : a.tone} title={a.title}>{a.text}</Notice>)}</div>
          : (d?.alerts ?? []).length ? <div className="a-stack" style={{ gap: 10 }}>{d.alerts.slice(0, 5).map((a: any) => <Notice key={a.id} tone="warn" title={a.kind}>{a.ref ?? ''} · {new Date(a.created_at).toLocaleString('el-GR')}</Notice>)}</div>
            : <p className="hx-small" style={{ fontSize: 14 }}>Τίποτα δεν χρειάζεται την προσοχή σου αυτή τη στιγμή.{(d?.models?.deprecations ?? []).length ? ` Προσοχή: ${d.models.deprecations.length} μοντέλα πλησιάζουν σε απόσυρση (ενότητα AI).` : ''}</p>}
      </Block>
    </div>
  );
}

function Products({ fx, d, setMsg, reload }: { fx: boolean; d: any; setMsg: (m: any) => void; reload: () => void }) {
  const o = d?.overview ?? {};
  const [adj, setAdj] = useState({ account: '', bucket: 'month', delta: '', note: '' });
  const [ask, setAsk] = useState(false); const [busy, setBusy] = useState(false);
  const plans = (Object.keys(CATALOG) as PlanId[]).filter((id) => CATALOG[id].public && CATALOG[id].family !== 'legacy');
  const valid = /^[0-9a-f-]{36}$/i.test(adj.account) && Number(adj.delta) !== 0 && !isNaN(Number(adj.delta)) && adj.note.trim().length >= 5;
  return (
    <div className="a-stack">
      <Block id="catalog" title="Κατάλογος & τιμές" note="Οι τιμές αλλάζουν μόνο με νέα έκδοση καταλόγου → έλεγχο συμφωνίας με το Polar → δημοσίευση. Ποτέ απευθείας σε ενεργές χρεώσεις."
        action={fx ? undefined : <button type="button" className="hx-btn hx-btn-quiet hx-btn-sm" onClick={() => post('/api/hyperadar/billing', { action: 'check' }).then((r) => setMsg(r.error ? { tone: 'bad', text: `Polar: ${r.error}` } : r.ok ? { tone: 'ok', text: 'Κατάλογος και Polar συμφωνούν πλήρως.' } : { tone: 'bad', text: `Διαφορές: ${r.issues.map((i: any) => `${i.key}: ${i.issue}`).join(' · ')}` }))}>Έλεγχος συμφωνίας με το Polar</button>}>
        <div className="hx-scroll"><table className="hx-table"><thead><tr><th scope="col">Πακέτο</th><th scope="col">Τιμές (με ΦΠΑ)</th><th scope="col">Καθαρά*</th><th scope="col">Περιεχόμενο</th><th scope="col">Χρήστες</th></tr></thead>
          <tbody>{plans.map((id) => { const p = CATALOG[id]; const pr = p.prices as Record<string, number | undefined>; return <tr key={id}><th scope="row"><span className="hx-serif" style={{ fontWeight: 600, fontSize: 16 }}>{p.name}</span><br /><span className="hx-small">{p.family === 'prepaid' ? 'Προπληρωμένο' : p.family === 'subscription' ? 'Συνδρομή' : 'Εταιρικό'}</span></th>
            <td>{pr.once ? eur(pr.once) : pr.month ? <>{eur(pr.month)}/μήνα<br /><span className="hx-small">{eur(pr.semester ?? 0)}/6μ · {eur(pr.year ?? 0)}/έτος</span></> : 'Κατόπιν συμφωνίας'}</td>
            <td>{pr.once ? eur(net(pr.once, false), 2) : pr.month ? `${eur(net(pr.month, true), 2)}/μήνα` : '—'}</td>
            <td>{p.credits_month ? `${p.credits_month} credits/μήνα` : Object.entries(p.rights ?? {}).map(([k, v]) => `${v} ${k[0].toUpperCase()}${k.slice(1)}`).join(' + ') || 'Εξατομικευμένα'}</td>
            <td>{p.users === 'custom' ? 'Κατά σύμβαση' : p.users}</td></tr>; })}</tbody></table></div>
        <p className="hx-small" style={{ marginTop: 10 }}>* Εκτίμηση: τιμή ÷ 1,24 − προμήθεια Polar 5% (+0,5% στις συνδρομές) − 0,50$. Προβλήματα καταλόγου: {fx ? 'κανένα' : (d?.catalog?.issues ?? []).length ? d.catalog.issues.join(' · ') : 'κανένα'}.</p>
      </Block>
      <Block id="customers" title="Πελάτες & συνδρομές" note="Ενεργά δικαιώματα ανά πακέτο και κατάσταση">
        {fx ? <div className="a-kpis"><Stat label="Ενεργές συνδρομές" value="79" note="48 Starter · 27 Pro · 4 Business" /><Stat label="Λήγουν στο τέλος περιόδου" value="5" /><Stat label="Εκκρεμεί πληρωμή" value="3" /><Stat label="Προπληρωμένα σε ισχύ" value="59" note="λήγουν τις επόμενες 7 ημέρες: 14" /></div>
          : objRows(o.entitlements).length ? <Bars rows={objRows(o.entitlements)} unit="" highlight={false} /> : <NotConnected>{DB_NOTE}</NotConnected>}
      </Block>
      <Block id="credits" title="Credits" note="Αχρησιμοποίητα υπόλοιπα σε ισχύ και χειροκίνητες διορθώσεις (ποτέ κάτω από το 0, πάντα με αιτιολογία)">
        {fx ? <div className="a-kpis"><Stat label="Μηνιαία credits σε ισχύ" value="4.820" /><Stat label="Extra credits σε ισχύ" value="310" /><Stat label="Μηνύματα Advisor/Personas" value="6.140" /></div>
          : objRows(o.unused_credits).length ? <Bars rows={objRows(o.unused_credits)} unit="" highlight={false} compact /> : <NotConnected>{DB_NOTE}</NotConnected>}
        <div className="a-form">
          <label><span className="hx-label">Λογαριασμός (κωδικός)</span><input className="hx-input" value={adj.account} onChange={(e) => setAdj({ ...adj, account: e.target.value.trim() })} placeholder="π.χ. 3f2a…-…" disabled={fx} /></label>
          <label><span className="hx-label">Υπόλοιπο</span><select className="hx-input" value={adj.bucket} onChange={(e) => setAdj({ ...adj, bucket: e.target.value })} disabled={fx}><option value="month">Μηνιαία credits</option><option value="extra">Extra credits</option><option value="advisor">Advisor/Personas</option></select></label>
          <label><span className="hx-label">Μεταβολή</span><input className="hx-input" inputMode="numeric" value={adj.delta} onChange={(e) => setAdj({ ...adj, delta: e.target.value })} placeholder="+10 ή −5" disabled={fx} /></label>
          <label style={{ gridColumn: '1 / -1' }}><span className="hx-label">Αιτιολογία (τουλάχιστον 5 χαρακτήρες)</span><input className="hx-input" value={adj.note} onChange={(e) => setAdj({ ...adj, note: e.target.value })} placeholder="π.χ. αποζημίωση για αποτυχημένη έρευνα" disabled={fx} /></label>
        </div>
        {fx ? <FxLocked /> : ask ? <Confirm busy={busy} rows={[['Λογαριασμός', adj.account], ['Υπόλοιπο', { month: 'Μηνιαία credits', extra: 'Extra credits', advisor: 'Advisor/Personas' }[adj.bucket] ?? adj.bucket], ['Μεταβολή', `${Number(adj.delta) > 0 ? '+' : ''}${Number(adj.delta)}`], ['Αιτιολογία', adj.note]]}
          onNo={() => setAsk(false)} onYes={() => { setBusy(true); post('/api/hyperadar/admin2027', { action: 'credit_adjust', ...adj, delta: Number(adj.delta), idem: crypto.randomUUID() }).then((r) => { setMsg(r.error ? { tone: 'bad', text: r.message ?? r.error } : { tone: 'ok', text: 'Η διόρθωση καταχωρήθηκε.' }); setAsk(false); setBusy(false); reload(); }); }} />
          : <button type="button" className="hx-btn hx-btn-ink hx-btn-sm" style={{ marginTop: 12 }} disabled={!valid} onClick={() => setAsk(true)}>Συνέχεια στην επιβεβαίωση</button>}
      </Block>
    </div>
  );
}

function Ai({ fx, d, m, setMsg, reload }: { fx: boolean; d: any; m: any; setMsg: (x: any) => void; reload: () => void }) {
  const o = d?.overview ?? {}; const F = ADMIN_FIXTURE;
  const fns = useMemo(() => (fx || !m?.functions ? ALL_FNS.map((fn) => { const p = DEFAULTS_V2[fn]; return { fn, label: FN_LABEL[fn], chain: [p.primary, p.fallback].filter(Boolean) as string[], profile: { ...p, enabled: p.enabled !== false } }; }) : m.functions), [fx, m]);
  const [cfg, setCfg] = useState('{}'); const [ask, setAsk] = useState<null | { kind: 'set' | 'rollback'; version?: number }>(null);
  return (
    <div className="a-stack">
      <Block id="cost" title="Κόστος AI" note={fx ? `${usd(F.ai.cost30)} τις τελευταίες 30 ημέρες · ${F.ai.failed30} αποτυχημένες κλήσεις · ${F.ai.downgrades30} μεταβάσεις σε κατώτερο μοντέλο` : 'Μετρημένο από τις κλήσεις, ανά λειτουργία (30 ημέρες)'}>
        {fx ? <Bars rows={F.ai.byFn} unit="$" />
          : objRows(o.ai_cost_30d).length ? <Bars rows={objRows(o.ai_cost_30d)} unit="$" /> : <NotConnected>Η μόνιμη καταγραφή κόστους ενεργοποιείται με το HYPERADAR_COSTLOG (μετά τη migration 002).</NotConnected>}
      </Block>
      <Block id="types" title="Κόστος ανά τύπο έρευνας" note="Πραγματικό κόστος AI ανά ολοκληρωμένη έρευνα (σχεδιασμός, αναζητήσεις, απαντήσεις, έλεγχος ποιότητας) — χωρίς Advisor και Personas">
        {fx ? <div className="hx-scroll"><table className="hx-table"><thead><tr><th scope="col">Τύπος</th><th scope="col">Έρευνες 30 ημερών</th><th scope="col">Μέσο κόστος</th><th scope="col">Σύνολο</th></tr></thead>
          <tbody>{F.costByType.map(([t, n, c]) => <tr key={t}><th scope="row">{t}</th><td>{num(n)}</td><td>{usd(c)}</td><td>{usd(n * c)}</td></tr>)}</tbody></table></div>
          : objRows(o.ai_cost_by_type_30d).length ? <Bars rows={objRows(o.ai_cost_by_type_30d)} unit="$" /> : <NotConnected>{DB_NOTE}</NotConnected>}
      </Block>
      <Block id="models" title="Μοντέλα & εφεδρικά" note={fx ? 'Προεπιλογές από την αξιολόγηση της 8/12' : `Σύνολο σε χρήση: ${m?.mode === 'v2' ? 'νέα μοντέλα (GPT-6)' : 'σημερινά μοντέλα'} · έκδοση ρυθμίσεων ${m?.active?.version ?? 0} · τιμές ελέγχθηκαν ${m?.price_checked ?? '—'}`}>
        {!fx && (d?.models?.deprecations ?? []).length > 0 && <div style={{ marginBottom: 12 }}><Notice tone="warn" title="Μοντέλα που αποσύρονται">{d.models.deprecations.map((r: any) => `${r.label}: ${r.shutdown} (${r.days_left} ημέρες)`).join(' · ')}</Notice></div>}
        <div className="hx-scroll"><table className="hx-table"><thead><tr><th scope="col">Λειτουργία</th><th scope="col">Μοντέλο → εφεδρικό</th><th scope="col">Reasoning</th><th scope="col">Μέγ. κόστος/κλήση</th><th scope="col">Κατάσταση</th></tr></thead>
          <tbody>{fns.map((f: any) => <tr key={f.fn}><th scope="row">{f.label}</th><td>{f.chain?.length ? f.chain.map((c: string, i: number) => <span key={c}>{i ? ' → ' : ''}<b style={{ fontWeight: i ? 400 : 600 }}>{c}</b>{MODEL_INFO[c]?.status === 'deprecated' ? ' ⚠' : ''}</span>) : <Tag tone="bad">{f.error ?? 'σφάλμα'}</Tag>}</td><td>{f.profile?.effort ?? '—'}</td><td>{f.profile?.max_cost_usd != null ? usd(f.profile.max_cost_usd) : '—'}</td><td>{f.profile?.enabled === false ? <Tag tone="bad">Ανενεργή</Tag> : <Tag tone="olive">Ενεργή</Tag>}</td></tr>)}</tbody></table></div>
        <details style={{ marginTop: 14 }}><summary className="hx-sum" style={{ fontWeight: 600 }}>Αλλαγή ρυθμίσεων μοντέλων</summary>
          <p className="hx-small" style={{ marginTop: 8 }}>JSON ανά λειτουργία. Ο server απορρίπτει μοντέλα που αποσύρονται, άγνωστα ή μη διαθέσιμα, και κατώτερα εφεδρικά χωρίς ρητή άδεια. Κάθε αποθήκευση δημιουργεί νέα έκδοση.</p>
          <textarea className="hx-input" rows={5} style={{ width: '100%', fontFamily: 'ui-monospace, Menlo, monospace', marginTop: 8 }} value={cfg} onChange={(e) => setCfg(e.target.value)} aria-label="Ρυθμίσεις μοντέλων (JSON)" disabled={fx} />
          {fx ? <FxLocked /> : ask ? <Confirm rows={ask.kind === 'set' ? [['Ενέργεια', 'Νέα έκδοση ρυθμίσεων μοντέλων'], ['Από έκδοση', String(m?.active?.version ?? 0)], ['Περιεχόμενο', cfg.slice(0, 200)]] : [['Ενέργεια', 'Επαναφορά ρυθμίσεων'], ['Σε έκδοση', ask.version ? `#${ask.version}` : 'Προεπιλογές του κώδικα']]}
            onNo={() => setAsk(null)} onYes={() => { const body = ask.kind === 'set' ? { action: 'set', config: JSON.parse(cfg), note: 'admin' } : { action: 'rollback', version: ask.version ?? 0 }; post('/api/hyperadar/models', body).then((r) => { setMsg(r.ok ? { tone: 'ok', text: ask.kind === 'set' ? `Αποθηκεύτηκε η έκδοση ${r.version}.` : 'Η επαναφορά ολοκληρώθηκε.' } : { tone: 'bad', text: (r.errors ?? [r.error]).join(' · ') }); setAsk(null); reload(); }); }} />
            : <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
              <button type="button" className="hx-btn hx-btn-quiet hx-btn-sm" onClick={() => { let c: any; try { c = JSON.parse(cfg); } catch { setMsg({ tone: 'bad', text: 'Το JSON δεν είναι έγκυρο.' }); return; } post('/api/hyperadar/models', { action: 'validate', config: c }).then((r) => setMsg(r.ok ? { tone: 'ok', text: 'Οι ρυθμίσεις είναι έγκυρες.' } : { tone: 'bad', text: (r.errors ?? [r.error]).join(' · ') })); }}>Έλεγχος εγκυρότητας</button>
              <button type="button" className="hx-btn hx-btn-ink hx-btn-sm" onClick={() => { try { JSON.parse(cfg); setAsk({ kind: 'set' }); } catch { setMsg({ tone: 'bad', text: 'Το JSON δεν είναι έγκυρο.' }); } }}>Συνέχεια στην αποθήκευση</button>
              <button type="button" className="hx-btn hx-btn-quiet hx-btn-sm" onClick={() => setAsk({ kind: 'rollback', version: 0 })}>Επαναφορά στις προεπιλογές</button>
            </div>}
          {!fx && (m?.history ?? []).length > 0 && <div style={{ marginTop: 12 }}>{m.history.map((h: any) => <div key={h.version} className="a-row"><span>#{h.version} {h.active ? <Tag tone="olive">ενεργή</Tag> : null} · {new Date(h.created_at).toLocaleString('el-GR')} · {h.note ?? ''}</span>{!h.active && <button type="button" className="hx-btn hx-btn-quiet hx-btn-sm" onClick={() => setAsk({ kind: 'rollback', version: h.version })}>Επαναφορά</button>}</div>)}</div>}
        </details>
      </Block>
      <Block id="queue" title="Ουρά ερευνών" note="Οι έρευνες τρέχουν στον server, ανεξάρτητα από τον browser του πελάτη">
        {fx ? <><div className="a-kpis"><Stat tone="olive" label="Σε εκτέλεση" value={`${F.queue.running} / ${F.queue.max}`} note="ταυτόχρονες (όριο ρυθμιζόμενο)" /><Stat label="Σε αναμονή" value={F.queue.queued} note={`διάμεση αναμονή ${F.queue.waitP50s}″`} /><Stat label="Αποτυχίες 24ω" value={F.queue.failed24h} note="με αυτόματη αποδέσμευση credits" /><Stat label="Έρευνες 30 ημερών" value={num(F.studies.total30)} /></div>
          <div style={{ marginTop: 16 }}><Bars rows={F.studies.byType} unit="" highlight={false} compact /></div></>
          : o.queue ? <div className="a-kpis"><Stat tone="olive" label="Σε εκτέλεση" value={o.queue.running ?? 0} /><Stat label="Σε αναμονή" value={o.queue.queued ?? 0} /><Stat label="Όριο ταυτόχρονων" value={o.queue_settings?.global_max_running ?? 8} /></div> : <NotConnected>{DB_NOTE}</NotConnected>}
      </Block>
    </div>
  );
}

function System({ fx, d, setMsg, reload }: { fx: boolean; d: any; setMsg: (x: any) => void; reload: () => void }) {
  const o = d?.overview ?? {}; const F = ADMIN_FIXTURE;
  const KEYS: [string, string][] = [['launch_date', 'Ημερομηνία έναρξης κυκλοφορίας (ξεκινά τις 90 ημέρες του One)'], ['queue', 'Όρια ουράς ερευνών'], ['corporate_limits', 'Όρια εταιρικών αρχείων'], ['personas', 'Μονάδες και όρια Personas'], ['retention', 'Διατήρηση ερευνών'], ['web_searches', 'Όρια αναζητήσεων'], ['one_offer', 'Προσφορά One']];
  const [key, setKey] = useState('launch_date'); const [val, setVal] = useState(''); const [ask, setAsk] = useState(false);
  const dbMB = fx ? F.infra.dbMB : o.db_bytes != null ? o.db_bytes / 1048576 : null;
  let parsed: any = undefined; try { parsed = val ? JSON.parse(val) : undefined; } catch { parsed = undefined; }
  return (
    <div className="a-stack">
      <Block id="infra" title="Υποδομή & χώρος">
        {dbMB != null ? <>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}><span>Βάση δεδομένων</span><b>{Math.round(dbMB)} MB από 500 MB</b></div>
          <div style={{ height: 10, background: T.track, borderRadius: 99, overflow: 'hidden', marginTop: 6 }}><div style={{ width: `${Math.min(100, (dbMB / 500) * 100)}%`, height: '100%', background: dbMB / 500 > 0.8 ? T.bad : T.black }} /></div>
          <p className="hx-small" style={{ marginTop: 6 }}>Όριο πακέτου Supabase Free. Πάνω από 80% χρειάζεται απόφαση (P-12/P-19).</p>
          <div style={{ marginTop: 14 }}><Bars rows={fx ? F.infra.tables : objRows(o.tables).map(([k, v]) => [k, Math.round(v / 10485.76) / 100] as [string, number])} unit=" MB" highlight={false} compact /></div>
        </> : <NotConnected>{DB_NOTE}</NotConnected>}
      </Block>
      <Block id="flags" title="Λειτουργίες (flags)" note="Αλλάζουν μόνο από τις μεταβλητές του Vercel, ανά περιβάλλον. Εδώ φαίνεται η τρέχουσα κατάσταση.">
        <div className="a-flags">{Object.entries(fx ? { HYPERADAR_LEDGER: false, HYPERADAR_COSTLOG: false, HYPERADAR_QUEUE: false, HYPERADAR_INTEL: false, HYPERADAR_WORKSPACES: false, HYPERADAR_MODELS_V2: false, HYPERADAR_BILLING_2027: false, HYPERADAR_PRICING_2027: false, HYPERADAR_ADMIN_2027: false } : d?.flags ?? {}).map(([k, v]) => <div key={k} className="a-flag"><code>{k}</code>{v ? <Tag tone="olive">Ανοιχτό</Tag> : <Tag>Κλειστό</Tag>}</div>)}</div>
      </Block>
      <Block id="alerts" title="Ειδοποιήσεις & σφάλματα" note="Πληρωμές που χρειάζονται έλεγχο, αποτυχίες ερευνών, όρια παρόχων">
        {fx ? <div className="a-stack" style={{ gap: 10 }}>{F.alerts.map((a) => <Notice key={a.title} tone={a.tone === 'info' ? 'info' : a.tone} title={a.title}>{a.text}</Notice>)}{F.errors.map((e) => <div key={e.at} className="a-row"><span><b>{e.what}</b><span className="hx-small" style={{ display: 'block' }}>{e.detail}</span></span><span className="hx-small">{new Date(e.at).toLocaleString('el-GR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span></div>)}</div>
          : (d?.alerts ?? []).length ? <div>{d.alerts.map((a: any) => <div key={a.id} className="a-row"><span><b>{a.kind}</b><span className="hx-small" style={{ display: 'block' }}>{a.ref ?? ''}</span></span><button type="button" className="hx-btn hx-btn-quiet hx-btn-sm" onClick={() => post('/api/hyperadar/admin2027', { action: 'alert_resolve', id: a.id }).then(() => reload())}>Σημείωση ως ελεγμένο</button></div>)}</div>
            : <p className="hx-small" style={{ fontSize: 14 }}>Καμία ανοιχτή ειδοποίηση.{o.ai_failed_30d ? ` Αποτυχημένες κλήσεις AI (30 ημέρες): ${o.ai_failed_30d}.` : ''}</p>}
      </Block>
      <Block id="settings" title="Ρυθμίσεις & όρια" note="Μόνο επιτρεπτά κλειδιά. Κάθε αλλαγή καταγράφεται με την προηγούμενη και τη νέα τιμή.">
        <div className="a-form">
          <label><span className="hx-label">Ρύθμιση</span><select className="hx-input" value={key} onChange={(e) => setKey(e.target.value)} disabled={fx}>{KEYS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label style={{ gridColumn: 'span 2' }}><span className="hx-label">Νέα τιμή (JSON)</span><input className="hx-input" value={val} onChange={(e) => setVal(e.target.value)} placeholder={key === 'launch_date' ? '"2027-03-01"' : '{"global_max_running":8}'} disabled={fx} /></label>
        </div>
        {fx ? <FxLocked /> : ask ? <Confirm rows={[['Ρύθμιση', KEYS.find((k) => k[0] === key)?.[1] ?? key], ['Νέα τιμή', val], ...(key === 'launch_date' ? [['Συνέπεια', 'Ξεκινά η εμπορική περίοδος και το παράθυρο 90 ημερών του One'] as [string, string]] : [])]}
          onNo={() => setAsk(false)} onYes={() => post('/api/hyperadar/admin2027', { action: 'setting', key, value: parsed }).then((r) => { setMsg(r.ok ? { tone: 'ok', text: 'Η ρύθμιση αποθηκεύτηκε.' } : { tone: 'bad', text: r.error }); setAsk(false); reload(); })} />
          : <button type="button" className="hx-btn hx-btn-ink hx-btn-sm" style={{ marginTop: 12 }} disabled={parsed === undefined} onClick={() => setAsk(true)}>Συνέχεια στην επιβεβαίωση</button>}
      </Block>
      <Block id="audit" title="Ιστορικό αλλαγών">
        {(fx ? F.audit : (d?.audit ?? []).map((a: any) => ({ at: a.created_at, who: a.actor_user_id ? 'admin' : 'σύστημα', what: a.action, detail: `${a.entity}:${a.entity_id ?? ''}` }))).length
          ? <div>{(fx ? F.audit : (d?.audit ?? []).map((a: any) => ({ at: a.created_at, who: a.actor_user_id ? 'admin' : 'σύστημα', what: a.action, detail: `${a.entity}:${a.entity_id ?? ''}` }))).map((a: any, i: number) => <div key={i} className="a-row"><span><b>{a.what}</b><span className="hx-small" style={{ display: 'block' }}>{a.detail}</span></span><span className="hx-small" style={{ textAlign: 'right' }}>{new Date(a.at).toLocaleString('el-GR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}<br />{a.who}</span></div>)}</div>
          : <NotConnected>{DB_NOTE}</NotConnected>}
      </Block>
    </div>
  );
}

const ACSS = `
.a-layout{display:grid;gap:24px;grid-template-columns:minmax(0,1fr)}
@media(min-width:1000px){.a-layout{grid-template-columns:260px minmax(0,1fr);align-items:start}}
.a-side{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none}
.a-side::-webkit-scrollbar{display:none}
@media(min-width:1000px){.a-side{flex-direction:column;position:sticky;top:16px}}
.a-side button{all:unset;box-sizing:border-box;cursor:pointer;display:flex;flex-direction:column;gap:2px;padding:12px 14px;border-radius:14px;min-width:180px;border:1px solid transparent}
.a-side button:hover{background:#fff;border-color:${T.line}}
.a-side button[aria-current="page"]{background:${T.black};color:#fff}
.a-side button[aria-current="page"] .a-ss{color:#CFCBC0}
.a-side button:focus-visible{outline:2px solid ${T.black};outline-offset:2px}
.a-sl{font-weight:700;font-size:14.5px}
.a-ss{font-size:12.5px;color:${T.mut};line-height:1.35;display:none}
@media(min-width:1000px){.a-ss{display:block}}
.a-jump{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
.a-jump a{font-size:13px;font-weight:600;color:${T.mut};border:1px solid ${T.line};border-radius:99px;padding:5px 11px;background:#fff}
.a-jump a:hover{color:${T.ink};border-color:${T.ink}}
.a-stack{display:grid;gap:16px;grid-template-columns:minmax(0,1fr)}
.a-block{padding:20px 22px;scroll-margin-top:16px}
.a-kpis{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr))}
.a-two{display:grid;gap:20px;grid-template-columns:1fr}
@media(min-width:900px){.a-two{grid-template-columns:1.5fr 1fr}}
.a-mini{background:${T.panel};border-radius:14px;padding:16px 18px;align-self:start}
.a-nc{border:1px dashed #D8D2C5;border-radius:14px;padding:16px 18px;background:${T.paper}}
.a-form{display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));margin-top:16px}
.a-form label{display:grid;gap:4px}
.a-confirm{margin-top:14px;border:2px solid ${T.black};border-radius:14px;padding:16px 18px;background:#fff}
.a-row{display:flex;justify-content:space-between;gap:12px;align-items:center;padding:10px 0;border-bottom:1px solid ${T.line};font-size:14px}
.a-flags{display:grid;gap:8px;grid-template-columns:repeat(auto-fill,minmax(260px,1fr))}
.a-flag{display:flex;justify-content:space-between;align-items:center;gap:8px;border:1px solid ${T.line};border-radius:12px;padding:10px 12px}
.a-flag code{font-size:12.5px;word-break:break-all}
`;
