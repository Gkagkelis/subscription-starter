'use client';
// HYPERADAR 2027 — My Hyperadar Studio (SPEC §25 · ADDENDUM §1): ο προσωπικός χώρος έρευνας του πελάτη.
// Πραγματικά δεδομένα: /api/hyperadar/studio (μόνο ανάγνωση, χωρίς χρέωση, χωρίς κλήση AI).
// Προεπισκόπηση: ?preview=<κατάσταση> με ΕΝΔΕΙΚΤΙΚΑ δεδομένα — μόνο εκτός παραγωγής, πάντα σημασμένα, χωρίς καμία κλήση API.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CATALOG, RESEARCH_TYPES, type PlanId } from '@/lib/hyperadar/plans2027';
import { STUDIO_FIXTURES, STUDIO_FIXTURE_LABELS, type StudioVM, type FxStudy } from '@/lib/hyperadar/fixtures2027';
import { Shell, Tag, Notice, Empty, Loading, FixtureBanner, T, SERIF, num } from '@/components/hyperadar/ds2027';
import { hxHref } from '@/lib/hyperadar/publicRoutes';

const TYPE: Record<string, string> = { quick: 'Quick', basic: 'Basic', plus: 'Plus', deep: 'Deep', strategic: 'Strategic' };
const STATUS: Record<string, [string, 'olive' | 'clay' | 'stone' | 'ink' | 'bad']> = { completed: ['Ολοκληρώθηκε', 'olive'], running: ['Σε εξέλιξη', 'ink'], queued: ['Στην ουρά', 'ink'], draft: ['Πρόχειρο', 'stone'], failed: ['Δεν ολοκληρώθηκε', 'bad'], cancelled: ['Ακυρώθηκε', 'stone'] };
const STAGE: Record<string, string> = { queued: 'Στην ουρά', start: 'Ερωτηματολόγιο & δείγμα', run: 'Απαντήσεις', chunk: 'Απαντήσεις', qc: 'Έλεγχος ποιότητας', micro: 'Συνθετικά προφίλ', save: 'Αποθήκευση' };
const STAGES = ['Στην ουρά', 'Ερωτηματολόγιο & δείγμα', 'Απαντήσεις', 'Έλεγχος ποιότητας', 'Συνθετικά προφίλ', 'Αποθήκευση'];
const dt = (s?: string | null) => (s ? new Date(s).toLocaleDateString('el-GR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const call = (body: any) => fetch('/api/hyperadar/studio', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, j: await r.json().catch(() => ({})) }));
type Tab = 'studies' | 'projects' | 'audiences' | 'intel' | 'personas' | 'exports' | 'team';

// Πραγματικά δεδομένα API → ίδιο μοντέλο προβολής με τα fixtures
function fromApi(ov: any, studies: any[]): StudioVM {
  const b = ov?.balances ?? {}; const pid = (ov?.plan?.id ?? null) as PlanId | null; const p = pid && CATALOG[pid] ? CATALOG[pid] : null;
  const ent = (ov?.entitlements ?? []).find((e: any) => e.plan === pid) ?? (ov?.entitlements ?? [])[0];
  const msgsTotal = typeof p?.advisor?.msgs_month === 'number' ? p.advisor.msgs_month : null;
  return {
    account: ov?.workspace ? 'Χώρος εργασίας' : 'Ο λογαριασμός μου', role: ov?.role ?? undefined,
    plan: { id: pid, name: ov?.plan?.name ?? 'Χωρίς ενεργό πακέτο', family: (p?.family as any) ?? 'none', status: !p ? 'none' : ent?.status === 'past_due' ? 'past_due' : ent?.cancel_at_period_end ? 'cancelling' : 'active', until: ent?.ends_at ?? ent?.period_end ?? undefined, renews: ent?.period_end ?? undefined },
    credits: p?.family === 'subscription' ? { month: b.credits_month ?? 0, monthTotal: p.credits_month ?? 0, monthExpires: b.credits_month_expires, extra: b.credits_extra ?? 0, extraExpires: b.credits_extra_next_expiry } : undefined,
    rights: b.quick || b.basic || b.plus ? { quick: b.quick, basic: b.basic, plus: b.plus, expires: b.rights_expire } : undefined,
    units: msgsTotal ? { used: Math.max(0, msgsTotal - (b.advisor_msgs ?? 0)), total: msgsTotal, label: p?.personas ? 'μονάδες Advisor & Personas' : 'μηνύματα Advisor' } : b.advisor_msgs ? { used: 0, total: b.advisor_msgs, label: 'μηνύματα Advisor' } : undefined,
    intel: b.comparisons || b.strategic ? { comparisons: b.comparisons ? [b.comparisons, p?.comparisons?.per_month ?? b.comparisons] : undefined, strategic: b.strategic ? [b.strategic, typeof p?.strategic?.per_month === 'number' ? p.strategic.per_month : b.strategic] : undefined } : undefined,
    jobs: (ov?.jobs ?? []).map((j: any) => ({ id: j.id, title: 'Έρευνα σε εξέλιξη', type: '', stage: Math.max(0, STAGES.indexOf(STAGE[String(j.stage).split(':')[0]] ?? '')), total: STAGES.length, stages: STAGES, started: j.created_at })),
    studies: studies.map((s: any) => ({ id: s.id, title: s.title, brief: s.brief ?? '', type: s.research_type, status: s.status, created: s.created_at, n: s.n ?? undefined, retention: s.retention_until ?? undefined })),
    projects: [], audiences: [], analyses: [], personas: [], exports: (p?.exports ?? []).map((e: string) => ({ pdf: 'PDF', csv_agg: 'Συγκεντρωτικό CSV', csv_rows: 'Ατομικά δεδομένα CSV (Excel)', xlsx: 'Excel', spss: 'SPSS', white_label: 'White-label αναφορές', executive: 'Executive reports' } as Record<string, string>)[e]).filter(Boolean)
  };
}

export default function Studio2027({ preview, fixturesAllowed }: { preview?: string; fixturesAllowed?: boolean }) {
  const fx = fixturesAllowed && preview && STUDIO_FIXTURES[preview] ? STUDIO_FIXTURES[preview] : null;
  const [vm, setVm] = useState<StudioVM | null>(fx);
  const [state, setState] = useState<'loading' | 'ready' | 'login' | 'error'>(fx ? 'ready' : 'loading');
  const load = useCallback(() => {
    if (fx) return;
    setState('loading');
    Promise.all([call({ action: 'overview' }), call({ action: 'studies' })]).then(([o, l]) => {
      if (o.status === 401) return setState('login');
      if (o.status !== 200) return setState('error');
      setVm(fromApi(o.j, l.j?.studies ?? [])); setState('ready');
    }).catch(() => setState('error'));
  }, [fx]);
  useEffect(() => { load(); }, [load]);

  return (
    <Shell active="studio" cta={false}>
      <style dangerouslySetInnerHTML={{ __html: SCSS }} />
      <div className="hx-wrap" style={{ paddingTop: 12 }}>
        {fixturesAllowed && (
          <div style={{ display: 'grid', gap: 10, marginBottom: 22 }}>
            <FixtureBanner>{fx ? <><b style={{ color: '#fff' }}>Δοκιμαστική προεπισκόπηση.</b> Κανένα από αυτά δεν είναι πραγματικός πελάτης, έρευνα ή υπόλοιπο· καμία ανάγνωση ή εγγραφή στη βάση. Η προεπισκόπηση υπάρχει μόνο εκτός παραγωγής.</> : 'Διάλεξε πακέτο ή κατάσταση για να δεις το Studio με ενδεικτικά δεδομένα (μόνο στην προεπισκόπηση, εκτός παραγωγής).'}</FixtureBanner>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between' }}>
              <nav aria-label="Πακέτα και καταστάσεις προεπισκόπησης" className="s-fxnav">{STUDIO_FIXTURE_LABELS.map(([k, l]) => <a key={k} href={`?preview=${k}`} aria-current={preview === k ? 'page' : undefined}>{l}</a>)}</nav>
              {fx && <a href="?" className="hx-btn hx-btn-quiet hx-btn-sm">Έξοδος από την προεπισκόπηση</a>}
            </div>
          </div>
        )}
        {state === 'loading' && <div className="hx-card" style={{ padding: 28 }}><Loading label="Φόρτωση του Studio…" lines={4} /></div>}
        {state === 'login' && <Empty title="Συνδέσου για να δεις το Studio σου" action={<a className="hx-btn hx-btn-ink" href={`/simulator/signin?next=${encodeURIComponent(hxHref('studio'))}`}>Σύνδεση</a>}>Εδώ αποθηκεύονται όλες οι έρευνές σου, τα υπόλοιπα του πακέτου σου και οι αναλύσεις του Hyperadar Intelligence.</Empty>}
        {state === 'error' && <ProblemNotice onRetry={load} />}
        {state === 'ready' && vm && <StudioView vm={vm} fixture={Boolean(fx)} onRetry={load} />}
      </div>
    </Shell>
  );
}

function ProblemNotice({ onRetry }: { onRetry: () => void }) {
  return <Notice tone="bad" title="Το Studio δεν φόρτωσε αυτή τη στιγμή" action={<button type="button" className="hx-btn hx-btn-ink hx-btn-sm" onClick={onRetry}>Δοκίμασε ξανά</button>}>Οι έρευνες και τα υπόλοιπά σου είναι ασφαλή — δεν χάθηκε τίποτα. Αν το πρόβλημα συνεχιστεί, γράψε μας στο info@viewscope.gr.</Notice>;
}

function Meter({ used, total }: { used: number; total: number }) {
  const left = Math.max(0, total - used);
  return <div style={{ height: 8, background: 'rgba(0,0,0,.08)', borderRadius: 99, overflow: 'hidden', marginTop: 10 }} role="img" aria-label={`Απομένουν ${left} από ${total}`}><div style={{ width: `${total ? (left / total) * 100 : 0}%`, height: '100%', background: 'currentColor', borderRadius: 99 }} /></div>;
}

function StudioView({ vm, fixture, onRetry }: { vm: StudioVM; fixture: boolean; onRetry: () => void }) {
  const [tab, setTab] = useState<Tab>('studies');
  const [q, setQ] = useState(''); const [type, setType] = useState(''); const [status, setStatus] = useState('');
  const [open, setOpen] = useState<FxStudy | null>(null);
  const p = vm.plan.id ? CATALOG[vm.plan.id] : null;
  const studies = useMemo(() => vm.studies.filter((s) => (!q || (s.title + ' ' + s.brief).toLocaleLowerCase('el-GR').includes(q.toLocaleLowerCase('el-GR'))) && (!type || s.type === type) && (!status || s.status === status)), [vm, q, type, status]);
  const expired = vm.plan.status === 'expired';
  const has = { folders: Boolean(p?.studio.folders), personas: Boolean(p?.personas), intel: Boolean(p?.comparisons || p?.strategic), team: (p?.users === 'custom' || (typeof p?.users === 'number' && p.users > 1)) };
  const tabs: [Tab, string, boolean][] = [['studies', 'Έρευνες', true], ['projects', 'Projects & φάκελοι', has.folders], ['audiences', 'Αποθηκευμένα κοινά', has.folders], ['intel', 'Intelligence', has.intel], ['personas', 'Synthetic Personas', has.personas], ['exports', 'Εξαγωγές', true], ['team', 'Ομάδα', has.team]];
  const newBtn = <a href="/simulator" className="hx-btn hx-btn-ink">Νέα έρευνα</a>;

  if (vm.problem) return (
    <div style={{ display: 'grid', gap: 20, gridTemplateColumns: 'minmax(0,1fr)' }}>
      <Header vm={vm} action={newBtn} />
      <ProblemNotice onRetry={onRetry} />
    </div>
  );
  return (
    <div style={{ display: 'grid', gap: 26, gridTemplateColumns: 'minmax(0,1fr)' }}>
      <Header vm={vm} action={expired ? <a href={hxHref('pricing')} className="hx-btn hx-btn-ink">Δες τα πακέτα</a> : newBtn} />
      {expired && <Notice tone="warn" title={`Το πακέτο ${vm.plan.name} έληξε στις ${dt(vm.plan.until)}`} action={<a href={hxHref('pricing')} className="hx-btn hx-btn-ink hx-btn-sm">Ανανέωση πακέτου</a>}>Οι έρευνές σου μένουν εδώ για ανάγνωση και λήψη έως {dt(vm.studies[0]?.retention)}. Νέες έρευνες ξεκινούν μόλις ενεργοποιήσεις ένα πακέτο.</Notice>}
      {vm.plan.status === 'past_due' && <Notice tone="warn" title="Εκκρεμεί η πληρωμή της συνδρομής σου">Μέχρι να ολοκληρωθεί, δεν προστίθενται νέα μηνιαία credits. Οι έρευνές σου και τα υπόλοιπα που έχεις παραμένουν.</Notice>}

      {/* Πακέτο και υπόλοιπα */}
      {!expired && vm.plan.family !== 'none' && (
        <section aria-label="Πακέτο και υπόλοιπα" className="s-tiles">
          <div className="s-tile" style={{ background: T.black, color: '#fff' }}>
            <p className="s-tl" style={{ color: '#CFCBC0' }}>Το πακέτο σου</p>
            <p className="hx-serif" style={{ fontSize: 30, fontWeight: 700, marginTop: 8 }}>{vm.plan.name}</p>
            <p style={{ fontSize: 13, color: '#CFCBC0', marginTop: 4 }}>{vm.plan.family === 'subscription' ? (vm.plan.status === 'cancelling' ? `Λήγει ${dt(vm.plan.until)}` : `Ανανεώνεται ${dt(vm.plan.renews)}`) : `Ισχύει έως ${dt(vm.plan.until)}`}</p>
            <a href={hxHref('pricing')} style={{ display: 'inline-block', marginTop: 6, padding: '8px 0', fontSize: 13, fontWeight: 700, color: T.neon }}>Αλλαγή πακέτου</a>
          </div>
          {vm.credits && (
            <div className="s-tile" style={{ background: T.oliveBg, color: T.olive }}>
              <p className="s-tl">Credits διαθέσιμα</p>
              <p className="hx-serif" style={{ fontSize: 34, fontWeight: 700, marginTop: 6 }}>{vm.credits.month + vm.credits.extra}</p>
              <p style={{ fontSize: 13 }}>{vm.credits.month} από {vm.credits.monthTotal} μηνιαία, έως {dt(vm.credits.monthExpires)}{vm.credits.extra ? ` · ${vm.credits.extra} extra, έως ${dt(vm.credits.extraExpires)}` : ''}</p>
              <Meter used={vm.credits.monthTotal - vm.credits.month} total={vm.credits.monthTotal} />
              {p && p.types.length > 0 && <p style={{ fontSize: 12, marginTop: 8, opacity: 0.85 }}>{p.types.filter((t) => t !== 'quick').map((t) => `${TYPE[t]} ${RESEARCH_TYPES[t].credits}`).join(' · ')} credits</p>}
            </div>
          )}
          {vm.rights && (
            <div className="s-tile" style={{ background: T.oliveBg, color: T.olive }}>
              <p className="s-tl">Διαθέσιμες έρευνες</p>
              <div style={{ display: 'flex', gap: 18, marginTop: 6, flexWrap: 'wrap' }}>{(['quick', 'basic', 'plus'] as const).filter((k) => vm.rights![k]).map((k) => <div key={k}><p className="hx-serif" style={{ fontSize: 34, fontWeight: 700 }}>{vm.rights![k]}</p><p style={{ fontSize: 13, fontWeight: 600 }}>{TYPE[k]}</p></div>)}</div>
              <p style={{ fontSize: 13, marginTop: 6 }}>Ισχύουν έως {dt(vm.rights.expires)}</p>
            </div>
          )}
          {vm.units && (
            <div className="s-tile" style={{ background: T.plumBg, color: T.plum }}>
              <p className="s-tl">Advisor{has.personas ? ' & Personas' : ''}</p>
              <p className="hx-serif" style={{ fontSize: 34, fontWeight: 700, marginTop: 6 }}>{vm.units.total - vm.units.used}<span style={{ fontSize: 16, fontWeight: 500 }}> / {vm.units.total}</span></p>
              <p style={{ fontSize: 13 }}>{vm.units.label} απομένουν</p>
              <Meter used={vm.units.used} total={vm.units.total} />
              {vm.personasNew && <p style={{ fontSize: 12, marginTop: 8 }}>Νέα συνθετικά πρόσωπα: {vm.personasNew.total - vm.personasNew.used} από {vm.personasNew.total} αυτόν τον μήνα</p>}
              {has.personas && <button type="button" className="s-link" onClick={() => setTab('personas')} style={{ color: T.plum }}>Τα συνθετικά σου πρόσωπα</button>}
            </div>
          )}
          {vm.intel && (
            <div className="s-tile" style={{ background: T.clayBg, color: T.clay }}>
              <p className="s-tl">Hyperadar Intelligence</p>
              {vm.intel.comparisons && <p style={{ marginTop: 8 }}><span className="hx-serif" style={{ fontSize: 28, fontWeight: 700 }}>{vm.intel.comparisons[0]}</span> <span style={{ fontSize: 13 }}>από {vm.intel.comparisons[1]} συγκριτικές</span></p>}
              {vm.intel.strategic && <p><span className="hx-serif" style={{ fontSize: 28, fontWeight: 700 }}>{vm.intel.strategic[0]}</span> <span style={{ fontSize: 13 }}>από {vm.intel.strategic[1]} στρατηγικές αναλύσεις</span></p>}
              <p style={{ fontSize: 12, marginTop: 6 }}>Ανανεώνονται κάθε μήνα</p>
              <button type="button" className="s-link" onClick={() => setTab('intel')} style={{ color: T.clay }}>Οι αναλύσεις σου</button>
            </div>
          )}
        </section>
      )}

      {/* Σε εξέλιξη */}
      {vm.jobs.length > 0 && (
        <section aria-labelledby="s-run" className="hx-card" style={{ padding: '20px 22px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}><h2 id="s-run" className="hx-h3">Σε εξέλιξη</h2><span className="hx-small">Συνεχίζει ακόμη κι αν κλείσεις τη σελίδα. Θα σε ειδοποιήσουμε όταν ολοκληρωθεί.</span></div>
          {vm.jobs.map((j) => (
            <div key={j.id} style={{ marginTop: 14 }} aria-live="polite">
              <p style={{ fontWeight: 600 }}>{j.title} {j.type && <Tag>{TYPE[j.type]}</Tag>}</p>
              <ol className="s-stages">{j.stages.map((st, i) => <li key={st} className={i < j.stage ? 'done' : i === j.stage ? 'now' : ''}><span aria-hidden />{st}{i === j.stage && <span className="hx-sr"> (τρέχον βήμα)</span>}</li>)}</ol>
              <p className="hx-small" style={{ marginTop: 6 }}>Βήμα {j.stage + 1} από {j.total} · ξεκίνησε {new Date(j.started).toLocaleTimeString('el-GR', { hour: '2-digit', minute: '2-digit' })}</p>
            </div>
          ))}
        </section>
      )}

      {/* Χώρος εργασίας */}
      <section aria-label="Ο χώρος σου">
        <div className="s-tabs" role="group" aria-label="Ενότητες Studio">
          {tabs.map(([k, l, ok]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}>{l}{!ok && <span aria-label="δεν περιλαμβάνεται στο πακέτο σου" style={{ marginLeft: 6, opacity: 0.6 }}>·</span>}</button>)}
        </div>
        <div style={{ paddingTop: 20 }}>
          {tab === 'studies' && (vm.studies.length === 0 ? <Welcome vm={vm} /> : (
            <>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
                <input className="hx-input" style={{ flex: '1 1 220px' }} aria-label="Αναζήτηση στις έρευνες" placeholder="Αναζήτηση σε τίτλους και αιτήματα" value={q} onChange={(e) => setQ(e.target.value)} />
                <select className="hx-input" aria-label="Τύπος έρευνας" value={type} onChange={(e) => setType(e.target.value)}><option value="">Όλοι οι τύποι</option>{Object.keys(TYPE).filter((k) => (p?.types ?? []).indexOf(k as any) >= 0 || vm.studies.some((x) => x.type === k)).map((k) => <option key={k} value={k}>{TYPE[k]}</option>)}</select>
                <select className="hx-input" aria-label="Κατάσταση" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Όλες οι καταστάσεις</option>{Object.keys(STATUS).map((k) => <option key={k} value={k}>{STATUS[k][0]}</option>)}</select>
              </div>
              {studies.length === 0 ? <Empty title="Καμία έρευνα δεν ταιριάζει στα φίλτρα" action={<button type="button" className="hx-btn hx-btn-quiet hx-btn-sm" onClick={() => { setQ(''); setType(''); setStatus(''); }}>Καθαρισμός φίλτρων</button>} /> :
                <div className="s-grid">{studies.map((s) => <StudyCard key={s.id} s={s} onOpen={() => setOpen(s)} />)}</div>}
            </>
          ))}
          {tab === 'projects' && (has.folders ? (vm.projects.length ? <div className="s-grid">{vm.projects.map((x) => <div key={x.name} className="hx-card s-card"><p className="hx-serif" style={{ fontSize: 19, fontWeight: 600 }}>{x.name}</p><p className="hx-small">{x.studies} {x.studies === 1 ? 'έρευνα' : 'έρευνες'} · ενημέρωση {dt(x.updated)}</p>{x.restricted && <Tag tone="clay">Περιορισμένη πρόσβαση</Tag>}</div>)}</div>
            : <Empty title="Δεν έχεις ακόμη projects">Τα projects και οι φάκελοι κρατούν μαζί τις έρευνες ενός πελάτη, προϊόντος ή στόχου.</Empty>) : <Locked what="Projects και φάκελοι" plans="Starter, Pro και Business" />)}
          {tab === 'audiences' && (has.folders ? (vm.audiences.length ? <div className="s-grid">{vm.audiences.map((x) => <div key={x.name} className="hx-card s-card"><p style={{ fontWeight: 700 }}>{x.name}</p><p className="hx-small">{x.detail}</p><p className="hx-small">Χρησιμοποιήθηκε σε {x.used} {x.used === 1 ? 'έρευνα' : 'έρευνες'}</p></div>)}</div>
            : <Empty title="Δεν έχεις αποθηκευμένα κοινά">Όταν αποθηκεύεις ένα κοινό, το ξαναχρησιμοποιείς σε επόμενες έρευνες με ένα πάτημα.</Empty>) : <Locked what="Αποθηκευμένα κοινά" plans="Starter, Pro και Business" />)}
          {tab === 'intel' && (has.intel ? (vm.analyses.length ? <div className="s-grid">{vm.analyses.map((x) => <div key={x.title} className="hx-card s-card"><Tag tone={x.kind === 'comparison' ? 'olive' : x.kind === 'strategic' ? 'plum' : 'ink'}>{x.kind === 'comparison' ? 'Συγκριτική ανάλυση' : x.kind === 'strategic' ? 'Strategic Intelligence' : 'Executive report'}</Tag><p className="hx-serif" style={{ fontSize: 18, fontWeight: 600, marginTop: 8 }}>{x.title}</p><p className="hx-small">{x.studies} έρευνες · {dt(x.date)}</p></div>)}</div>
            : <Empty title="Δεν υπάρχουν ακόμη αναλύσεις">Σύγκρινε ολοκληρωμένες έρευνες ή σύνθεσε πολλές μαζί σε στρατηγική εικόνα για τη διοίκηση.</Empty>) : <Locked what="Συγκριτικές αναλύσεις και Strategic Intelligence" plans="Pro (συγκριτικές) και Business (Strategic)" />)}
          {tab === 'personas' && (has.personas ? (vm.personas.length ? <div className="s-grid">{vm.personas.map((x) => <div key={x.name} className="hx-card s-card"><Tag tone="plum">Συνθετικό πρόσωπο</Tag><p className="hx-serif" style={{ fontSize: 18, fontWeight: 600, marginTop: 8 }}>{x.name}</p><p className="hx-small">{x.detail}</p><p className="hx-small">Από: {x.study}</p></div>)}</div>
            : <Empty title="Δεν έχεις ακόμη συνθετικά πρόσωπα">Τα συνθετικά πρόσωπα (Synthetic Personas) δημιουργούνται από το κοινό μιας έρευνας και απαντούν σε συνεντεύξεις σε βάθος με βάση τα αποτελέσματά της.</Empty>) : <Locked what="Synthetic Personas" plans="Pro και Business" />)}
          {tab === 'exports' && <div className="hx-card" style={{ padding: 22 }}><p style={{ fontWeight: 700 }}>Μορφές εξαγωγής στο πακέτο σου</p><div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>{vm.exports.map((e) => <Tag key={e} tone="olive">{e}</Tag>)}</div><p className="hx-small" style={{ marginTop: 12 }}>Οι εξαγωγές γίνονται από την προβολή κάθε ολοκληρωμένης έρευνας και υπολογίζονται από τα ίδια αποθηκευμένα δεδομένα με τα γραφήματα.</p></div>}
          {tab === 'team' && (has.team ? (vm.team?.length ? <div className="hx-card" style={{ overflow: 'hidden' }}><table className="hx-table"><thead><tr><th scope="col">Μέλος</th><th scope="col">Ρόλος</th></tr></thead><tbody>{vm.team.map((m) => <tr key={m.name}><td>{m.name}</td><td>{m.role}</td></tr>)}</tbody></table></div>
            : <Empty title="Δεν έχεις προσκαλέσει ακόμη συνεργάτες">Το {p?.name} περιλαμβάνει {p?.users === 'custom' ? 'εξατομικευμένο αριθμό' : p?.users} χρήστες με κοινό υπόλοιπο.</Empty>) : <Locked what="Ομαδική εργασία" plans="Pro (3 χρήστες) και Business (10 χρήστες)" />)}
        </div>
      </section>
      {open && <StudyPanel s={open} fixture={fixture} onClose={() => setOpen(null)} />}
    </div>
  );
}

function Header({ vm, action }: { vm: StudioVM; action: React.ReactNode }) {
  return (
    <header style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', paddingTop: 8 }}>
      <div><p className="hx-label">My Hyperadar Studio</p><h1 className="hx-h2" style={{ fontSize: 'clamp(30px,4vw,42px)', marginTop: 6 }}>Ο χώρος της έρευνάς σου</h1><p className="hx-small" style={{ marginTop: 6 }}>{vm.account}{vm.role ? ` · ${vm.role}` : ''}</p></div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}><a href={hxHref('demo')} className="hx-btn hx-btn-quiet">Δες το demo</a>{action}</div>
    </header>
  );
}
function Locked({ what, plans }: { what: string; plans: string }) {
  return <Empty title={`${what}: δεν περιλαμβάνεται στο πακέτο σου`} action={<a href={hxHref('pricing')} className="hx-btn hx-btn-quiet hx-btn-sm">Δες τι περιλαμβάνει κάθε πακέτο</a>}>Διαθέσιμο στα {plans}. Ό,τι έχεις ήδη δημιουργήσει μένει πάντα στο Studio σου.</Empty>;
}
function Welcome({ vm }: { vm: StudioVM }) {
  const ideas = ['Θα αγόραζαν το νέο μου προϊόν; Σε ποια τιμή;', 'Ποιο από δύο μηνύματα πείθει περισσότερο;', 'Τι εμποδίζει τους πελάτες μου να επιστρέψουν;'];
  return (
    <div className="hx-panel" style={{ padding: 'clamp(20px,4vw,40px)', display: 'grid', gap: 18, gridTemplateColumns: 'minmax(0,1fr)' }}>
      <div><h2 className="hx-h2">Η πρώτη σου έρευνα ξεκινά με μια ερώτηση</h2><p className="hx-lead" style={{ marginTop: 10 }}>Γράψε με δικά σου λόγια τι θέλεις να μάθεις. Το Hyperadar σχεδιάζει το ερωτηματολόγιο και εσύ αποφασίζεις πριν τρέξει.{vm.rights?.basic ? ` Έχεις ${vm.rights.basic} Basic έρευνες διαθέσιμες έως ${dt(vm.rights.expires)}.` : ''}</p></div>
      <div className="s-grid">{ideas.map((x) => <div key={x} className="hx-card s-card"><p className="hx-label">Για παράδειγμα</p><p className="hx-serif" style={{ fontSize: 17, marginTop: 6 }}>«{x}»</p></div>)}</div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}><a href="/simulator" className="hx-btn hx-btn-ink" style={{ whiteSpace: 'normal' }}>Ξεκίνα την πρώτη σου έρευνα</a><a href={hxHref('demo')} className="hx-btn hx-btn-quiet" style={{ whiteSpace: 'normal' }}>Δες πρώτα μια ολοκληρωμένη έρευνα</a></div>
    </div>
  );
}
function StudyCard({ s, onOpen }: { s: FxStudy; onOpen: () => void }) {
  const st = STATUS[s.status] ?? [s.status, 'stone'];
  return (
    <article className="hx-card s-card s-study">
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}><Tag tone={st[1]}>{st[0]}</Tag><Tag>{TYPE[s.type] ?? s.type}</Tag>{s.project && <span className="hx-small">· {s.project}</span>}</div>
      <h3 className="hx-serif" style={{ fontSize: 19, fontWeight: 600, lineHeight: 1.3, margin: '10px 0 0' }}>{s.title}</h3>
      {s.brief && <p className="hx-small s-brief" style={{ fontSize: 14, marginTop: 6 }}>{s.brief}</p>}
      <p className="hx-small" style={{ marginTop: 10 }}>{dt(s.created)}{s.n ? ` · ${num(s.n)} προφίλ` : ''}{s.audience ? ` · ${s.audience}` : ''}</p>
      <div style={{ flex: 1 }} />
      <div className="s-foot">
        <span className="hx-small">{s.insights ? 'Insights' : ''}{s.insights && s.advisor ? ' · ' : ''}{s.advisor ? 'Advisor' : ''}{!s.insights && !s.advisor ? (s.retention ? `Διατηρείται έως ${dt(s.retention)}` : '') : ''}</span>
        <button type="button" className="hx-btn hx-btn-quiet hx-btn-sm" onClick={onOpen}>{s.status === 'completed' ? 'Άνοιγμα' : 'Λεπτομέρειες'}</button>
      </div>
    </article>
  );
}
function StudyPanel({ s, fixture, onClose }: { s: FxStudy; fixture: boolean; onClose: () => void }) {
  const [full, setFull] = useState<any>(null);
  useEffect(() => { if (!fixture && s.status === 'completed') call({ action: 'study', id: s.id }).then(({ j }) => setFull(j.study ?? null)); }, [s, fixture]);
  return (
    <section className="hx-card" style={{ padding: 'clamp(20px,3vw,32px)' }} aria-labelledby="s-open">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start' }}><h2 id="s-open" className="hx-h3">{s.title}</h2><button type="button" className="hx-btn hx-btn-quiet hx-btn-sm" onClick={onClose}>Κλείσιμο</button></div>
      {s.brief && <p style={{ color: T.mut, marginTop: 10 }}>{s.brief}</p>}
      {fixture && <div style={{ marginTop: 14 }}><Notice title="Ενδεικτική έρευνα">Στην προεπισκόπηση με ενδεικτικά δεδομένα δεν υπάρχουν αποθηκευμένα αποτελέσματα. Για να δεις πώς εμφανίζεται μια ολοκληρωμένη έρευνα, άνοιξε το <a href={hxHref('demo')} style={{ fontWeight: 700, textDecoration: 'underline' }}>demo</a>.</Notice></div>}
      {!fixture && s.status !== 'completed' && <p className="hx-small" style={{ marginTop: 12 }}>Τα αποτελέσματα εμφανίζονται όταν ολοκληρωθεί η έρευνα.</p>}
      {!fixture && s.status === 'completed' && !full && <div style={{ marginTop: 14 }}><Loading lines={3} /></div>}
      {full && (full.results?.results ?? []).slice(0, 100).map((r: any, i: number) => { const top = (r.distribution ?? []).slice().sort((a: any, b: any) => b.pct - a.pct)[0]; return <div key={i} style={{ borderTop: `1px solid ${T.line}`, padding: '10px 0', fontSize: 14.5 }}><b>Q{i + 1}.</b> {r.text}{top ? <span style={{ color: T.mut }}> — {top.label}: {String(top.pct).replace('.', ',')}%</span> : null}</div>; })}
      <p className="hx-small" style={{ marginTop: 12 }}>Η επαναπροβολή δεν χρεώνει και δεν καλεί ξανά μοντέλα AI.</p>
    </section>
  );
}

const SCSS = `
.s-fxnav{display:flex;gap:6px;flex-wrap:wrap}
.s-link{all:unset;cursor:pointer;display:inline-block;margin-top:8px;padding:6px 0;font-size:13px;font-weight:700;text-decoration:underline;text-underline-offset:4px}
.s-link:focus-visible{outline:2px solid currentColor;outline-offset:2px;border-radius:4px}
.s-fxnav a{border:1px solid ${T.line};background:#fff;border-radius:999px;padding:7px 13px;font-size:13px;font-weight:600;color:${T.mut}}
.s-fxnav a[aria-current="page"]{background:${T.black};border-color:${T.black};color:#fff}
.s-tiles{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr))}
.s-tile{border-radius:18px;padding:18px 20px;min-width:0}
.s-tl{font-size:12.5px;font-weight:700}
.s-stages{list-style:none;padding:0;margin:10px 0 0;display:flex;gap:4px;flex-wrap:wrap}
.s-stages li{display:flex;align-items:center;gap:6px;font-size:12.5px;color:${T.soft};padding:5px 10px 5px 8px;border-radius:99px;background:${T.paper}}
.s-stages li span{width:8px;height:8px;border-radius:99px;background:#D8D2C5}
.s-stages li.done{color:${T.olive};background:${T.oliveBg}}
.s-stages li.done span{background:${T.olive}}
.s-stages li.now{color:#fff;background:${T.black};font-weight:700}
.s-stages li.now span{background:${T.neon}}
.s-tabs{display:flex;gap:4px;overflow-x:auto;border-bottom:1px solid ${T.line};scrollbar-width:none}
.s-tabs::-webkit-scrollbar{display:none}
.s-tabs button{all:unset;cursor:pointer;padding:12px 14px;font-weight:600;font-size:14.5px;color:${T.mut};border-bottom:2px solid transparent;margin-bottom:-1px;white-space:nowrap}
.s-tabs button[aria-pressed="true"]{color:${T.ink};border-bottom-color:${T.black}}
.s-tabs button:hover{color:${T.ink}}
.s-tabs button:focus-visible{outline:2px solid ${T.black};outline-offset:-2px;border-radius:8px}
.s-grid{display:grid;gap:14px;grid-template-columns:repeat(auto-fill,minmax(min(100%,280px),1fr))}
.s-card{padding:18px 20px;display:flex;flex-direction:column;gap:4px;min-width:0}
.s-study:hover{border-color:#CFC8BA}
.s-brief{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.s-foot{display:flex;justify-content:space-between;align-items:center;gap:10px;border-top:1px solid ${T.line};padding-top:12px;margin-top:12px}
`;
