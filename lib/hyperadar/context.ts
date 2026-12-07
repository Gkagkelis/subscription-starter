// Hyperadar — «Πλαίσιο αγοράς»: επίσημα νούμερα της Eurostat για την Ελλάδα (και σύγκριση με ΕΕ)
// Τροφοδοτεί (α) την κάρτα «Πλαίσιο αγοράς» στα αποτελέσματα και (β) τη «γείωση» των εκτιμήσεων.
// ΔΕΝ αλλάζει τον τρόπο που δουλεύει το μοντέλο — προσθέτει δεδομένα. Αν κάτι λείπει, η έρευνα τρέχει όπως πριν.
//   τιμές:      prc_hicp_minr (ετήσια μεταβολή ανά κατηγορία, κάθε μήνα)
//   αγορά:      nama_10_co3_p3 (δαπάνη νοικοκυριών ανά κατηγορία, εκατ. €) + lfst_hhnhtych (νοικοκυριά)
//   εισόδημα:   hbs_str_t223 × hbs_exp_t133 (δαπάνη ανά πεμπτημόριο εισοδήματος), hbs_str_t224 × hbs_exp_t134 (νοικοκυριά με/χωρίς παιδιά)
//   περιοχή:    nama_10r_2hhinc (διαθέσιμο εισόδημα ανά κάτοικο), nama_10r_2gdp (ΑΕΠ ανά κάτοικο) ανά περιφέρεια
//   λιανική:    sts_trtu_m (όγκος πωλήσεων, μεταβολή σε έναν χρόνο)
//   τουρισμός:  tour_occ_nin2 (διανυκτερεύσεις ανά περιφέρεια)

import { llmJson } from './brain';
import { fetchTable, cells, lab } from './official';
import { fx } from './models';

const EU = 'EU27_2020';
const NUTS2: Record<string, string> = {
  EL30: 'Αττική', EL41: 'Βόρειο Αιγαίο', EL42: 'Νότιο Αιγαίο', EL43: 'Κρήτη', EL51: 'Αν. Μακεδονία & Θράκη', EL52: 'Κεντρική Μακεδονία',
  EL53: 'Δυτική Μακεδονία', EL54: 'Ήπειρος', EL61: 'Θεσσαλία', EL62: 'Ιόνια Νησιά', EL63: 'Δυτική Ελλάδα', EL64: 'Στερεά Ελλάδα', EL65: 'Πελοπόννησος'
};
const CITY_NUTS: Record<string, string> = {
  'Αθήνα': 'EL30', 'Θεσσαλονίκη': 'EL52', 'Πάτρα': 'EL63', 'Ηράκλειο': 'EL43', 'Λάρισα': 'EL61', 'Βόλος': 'EL61', 'Ιωάννινα': 'EL54',
  'Χανιά': 'EL43', 'Καβάλα': 'EL51', 'Καλαμάτα': 'EL65', 'Ρόδος': 'EL42', 'Χαλκίδα': 'EL64', 'Αλεξανδρούπολη': 'EL51', 'Κέρκυρα': 'EL62',
  'Τρίκαλα': 'EL61', 'Σέρρες': 'EL52',
  // ελεύθερο κείμενο: συνηθισμένες ονομασίες περιφερειών/νησιών
  'Αττική': 'EL30', 'Κρήτη': 'EL43', 'Θεσσαλία': 'EL61', 'Ήπειρος': 'EL54', 'Πελοπόννησος': 'EL65', 'Κυκλάδες': 'EL42', 'Δωδεκάνησα': 'EL42',
  'Μακεδονία': 'EL52', 'Θράκη': 'EL51', 'Κέρκυρα ': 'EL62', 'Ζάκυνθος': 'EL62', 'Κεφαλονιά': 'EL62', 'Λέσβος': 'EL41', 'Χίος': 'EL41',
  'Κοζάνη': 'EL53', 'Καστοριά': 'EL53', 'Φλώρινα': 'EL53', 'Λαμία': 'EL64', 'Εύβοια': 'EL64', 'Τρίπολη': 'EL65', 'Ναύπλιο': 'EL65',
  'Αγρίνιο': 'EL63', 'Πύργος': 'EL63', 'Δράμα': 'EL51', 'Ξάνθη': 'EL51', 'Κομοτηνή': 'EL51', 'Κατερίνη': 'EL52', 'Βέροια': 'EL52',
  'Σαντορίνη': 'EL42', 'Μύκονος': 'EL42', 'Νάξος': 'EL42', 'Σύρος': 'EL42', 'Κως': 'EL42', 'Ρέθυμνο': 'EL43', 'Άγιος Νικόλαος': 'EL43'
};
export function regionToNuts(region?: string | null): string | null {
  if (!region) return null;
  const r = region.trim();
  if (CITY_NUTS[r]) return CITY_NUTS[r];
  const hit = Object.keys(CITY_NUTS).find((k) => r.includes(k.trim()));
  return hit ? CITY_NUTS[hit] : null;
}

export type MarketContextData = {
  fetched_at: string;
  prices: { month: string; items: Record<string, { l: string; el: number; eu?: number; m: string }> };
  market: { year: string; households_k: number | null; items: Record<string, { l: string; meur: number; share: number; eu_share?: number }> };
  income: Record<string, { q1: number; q5: number; ratio: number; kids?: number }>; // ανά κατηγορία δαπάνης (HBS 2020): € PPS ανά νοικοκυριό
  hbs_year: string;
  regions: { year: string; inc: Record<string, number>; gdp_year: string; gdp: Record<string, number>; inc_el?: number; gdp_el?: number };
  retail: { month: string; items: Record<string, { l: string; el: number; eu?: number }> };
  tourism: { year: string; nights: Record<string, { n: number; prev?: number }> };
};

// ---------- Ανανέωση (admin) ----------
export async function refreshContext(): Promise<{ data: MarketContextData; report: [string, string | number][] }> {
  const report: [string, string | number][] = [];
  const [hicp, co3, hh, s223, e133, s224, e134, inc, gdp, ret, tour] = await Promise.all([
    fetchTable('prc_hicp_minr', '&unit=RCH_A', 3, ['EL', EU]),
    fetchTable('nama_10_co3_p3', '&unit=CP_MEUR', 4, ['EL', EU]),
    fetchTable('lfst_hhnhtych', '&phhcomp=TOTAL&n_child=TOTAL&agechild=TOTAL&unit=THS_HH', 2),
    fetchTable('hbs_str_t223', '', 1),
    fetchTable('hbs_exp_t133', '&unit=PPS_HH', 1),
    fetchTable('hbs_str_t224', '', 1),
    fetchTable('hbs_exp_t134', '&unit=PPS_HH', 1),
    fetchTable('nama_10r_2hhinc', '&na_item=B6N&direct=BAL&unit=EUR_HAB', 3, ['EL', ...Object.keys(NUTS2)]),
    fetchTable('nama_10r_2gdp', '&unit=EUR_HAB', 2, ['EL', ...Object.keys(NUTS2)]),
    fetchTable('sts_trtu_m', '&indic_bt=VOL_SLS&s_adj=CA&unit=PCH_SM', 4, ['EL', EU]),
    fetchTable('tour_occ_nin2', '&c_resid=TOTAL&unit=NR&nace_r2=I551-I553', 2, ['EL', ...Object.keys(NUTS2)])
  ]);

  // Τιμές: για κάθε κατηγορία ο πιο πρόσφατος μήνας με ελληνική τιμή
  const prices: MarketContextData['prices'] = { month: '', items: {} };
  if (hicp) {
    const by: Record<string, Record<string, Record<string, number>>> = {};
    for (const c of cells(hicp)) ((by[c.coicop18] ??= {})[c.time] ??= {})[c.geo] = c.v;
    for (const [cp, t] of Object.entries(by)) {
      const months = Object.keys(t).filter((m) => t[m].EL != null).sort();
      if (!months.length) continue;
      const m = months[months.length - 1];
      prices.items[cp] = { l: lab(hicp, 'coicop18', cp), el: t[m].EL, eu: t[m][EU], m };
      if (m > prices.month) prices.month = m;
    }
  }
  report.push(['τιμές (κατηγορίες)', Object.keys(prices.items).length]);

  // Μέγεθος αγοράς: δαπάνη νοικοκυριών ανά κατηγορία (εκατ. €) + μερίδιο στη συνολική κατανάλωση (Ελλάδα και ΕΕ)
  const market: MarketContextData['market'] = { year: '', households_k: null, items: {} };
  if (co3) {
    const by: Record<string, Record<string, Record<string, number>>> = {};
    for (const c of cells(co3)) ((by[c.time] ??= {})[c.geo] ??= {})[c.coicop] = c.v;
    const year = Object.keys(by).filter((y) => by[y].EL?.TOTAL).sort().pop();
    if (year) {
      market.year = year;
      const el = by[year].EL, eu = by[year][EU];
      for (const [cp, v] of Object.entries(el)) {
        if (cp === 'TOTAL' || !/^CP\d{2,3}$/.test(cp)) continue;
        market.items[cp] = { l: lab(co3, 'coicop', cp), meur: Math.round(v), share: Math.round((v / el.TOTAL) * 1000) / 10,
          eu_share: eu?.TOTAL && eu[cp] != null ? Math.round((eu[cp] / eu.TOTAL) * 1000) / 10 : undefined };
      }
    }
  }
  if (hh) { const v = cells(hh).sort((a, b) => (a.time < b.time ? 1 : -1))[0]; market.households_k = v ? v.v : null; }
  report.push(['μέγεθος αγοράς (κατηγορίες)', `${Object.keys(market.items).length} · ${market.year} · νοικοκυριά ${market.households_k ?? '—'} χιλ.`]);

  // Δαπάνη ανά εισόδημα: μερίδιο (‰) × συνολική δαπάνη του πεμπτημορίου
  const income: MarketContextData['income'] = {};
  let hbsYear = '';
  if (s223 && e133) {
    hbsYear = Object.keys(s223.dimension.time.category.index).pop() as string;
    const tot: Record<string, number> = {}; for (const c of cells(e133)) tot[c.quant_inc] = c.v;
    const sh: Record<string, Record<string, number>> = {}; for (const c of cells(s223)) (sh[c.coicop] ??= {})[c.quant_inc] = c.v;
    let kids: Record<string, Record<string, number>> = {}, ktot: Record<string, number> = {};
    if (s224 && e134) { for (const c of cells(e134)) ktot[c.hhcomp] = c.v; for (const c of cells(s224)) (kids[c.coicop] ??= {})[c.hhcomp] = c.v; }
    for (const [cp, q] of Object.entries(sh)) {
      if (!/^CP\d{2,3}$/.test(cp) || q.QU1 == null || q.QU5 == null || !tot.QU1 || !tot.QU5) continue;
      const q1 = (q.QU1 / 1000) * tot.QU1, q5 = (q.QU5 / 1000) * tot.QU5;
      if (q1 <= 0) continue;
      const k = kids[cp];
      const withK = k?.A2_DCH != null && ktot.A2_DCH ? (k.A2_DCH / 1000) * ktot.A2_DCH : null;
      const noK = k?.A2 != null && ktot.A2 ? (k.A2 / 1000) * ktot.A2 : null;
      income[cp] = { q1: Math.round(q1), q5: Math.round(q5), ratio: Math.round((q5 / q1) * 10) / 10, kids: withK && noK ? Math.round((withK / noK) * 100) / 100 : undefined };
    }
  }
  report.push(['δαπάνη ανά εισόδημα (κατηγορίες)', `${Object.keys(income).length} · ${hbsYear}`]);

  // Περιφέρειες: εισόδημα και ΑΕΠ ανά κάτοικο
  const regions: MarketContextData['regions'] = { year: '', inc: {}, gdp_year: '', gdp: {} };
  const regLatest = (j: any, into: Record<string, number>) => {
    const by: Record<string, Record<string, number>> = {};
    for (const c of cells(j)) (by[c.time] ??= {})[c.geo] = c.v;
    const year = Object.keys(by).filter((y) => Object.keys(by[y]).filter((g) => g !== 'EL').length >= 10).sort().pop() ?? '';
    if (year) for (const [g, v] of Object.entries(by[year])) into[g] = v;
    return year;
  };
  if (inc) { regions.year = regLatest(inc, regions.inc); regions.inc_el = regions.inc.EL; }
  if (gdp) { regions.gdp_year = regLatest(gdp, regions.gdp); regions.gdp_el = regions.gdp.EL; }
  report.push(['περιφέρειες', `εισόδημα ${Object.keys(regions.inc).length} (${regions.year}) · ΑΕΠ ${Object.keys(regions.gdp).length} (${regions.gdp_year})`]);

  // Λιανική: όγκος πωλήσεων, μεταβολή σε έναν χρόνο (πιο πρόσφατος μήνας ανά κλάδο)
  const retail: MarketContextData['retail'] = { month: '', items: {} };
  if (ret) {
    const by: Record<string, Record<string, Record<string, number>>> = {};
    for (const c of cells(ret)) ((by[c.nace_r2] ??= {})[c.time] ??= {})[c.geo] = c.v;
    for (const [n, t] of Object.entries(by)) {
      if (!n.startsWith('G47')) continue;
      const months = Object.keys(t).filter((m) => t[m].EL != null).sort();
      if (!months.length) continue;
      const m = months[months.length - 1];
      retail.items[n] = { l: lab(ret, 'nace_r2', n), el: t[m].EL, eu: t[m][EU] };
      if (m > retail.month) retail.month = m;
    }
  }
  report.push(['λιανική (κλάδοι)', `${Object.keys(retail.items).length} · ${retail.month}`]);

  // Τουρισμός: διανυκτερεύσεις ανά περιφέρεια (τελευταίο έτος + προηγούμενο)
  const tourism: MarketContextData['tourism'] = { year: '', nights: {} };
  if (tour) {
    const by: Record<string, Record<string, number>> = {};
    for (const c of cells(tour)) (by[c.geo] ??= {})[c.time] = c.v;
    const years = Array.from(new Set(cells(tour).map((c) => c.time))).sort();
    const y = years[years.length - 1], p = years[years.length - 2];
    tourism.year = y ?? '';
    for (const [g, t] of Object.entries(by)) if (t[y] != null) tourism.nights[g] = { n: t[y], prev: p ? t[p] : undefined };
  }
  report.push(['τουρισμός (περιοχές)', `${Object.keys(tourism.nights).length} · ${tourism.year}`]);

  return { data: { fetched_at: new Date().toISOString(), prices, market, income, hbs_year: hbsYear, regions, retail, tourism }, report };
}

// ---------- Αποθήκευση / φόρτωση ----------
const SB = () => ({ url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY });
let _cache: { at: number; data: MarketContextData | null } | null = null;
export async function saveContext(data: MarketContextData) {
  const { url, key } = SB(); if (!url || !key) return false;
  const h = { apikey: key, Authorization: `Bearer ${key}`, 'content-type': 'application/json' };
  const r = await fetch(`${url}/rest/v1/hyperadar_usage`, { method: 'POST', headers: { ...h, Prefer: 'return=minimal' },
    body: JSON.stringify({ var: 'eurostat', result_type: 'official_context', model: 'eurostat', question: JSON.stringify(data) }) });
  if (!r.ok) return false;
  const list = await fetch(`${url}/rest/v1/hyperadar_usage?select=id&result_type=eq.official_context&order=created_at.desc`, { headers: h, cache: 'no-store' }).then((x) => x.json()).catch(() => []);
  const old = (Array.isArray(list) ? list : []).slice(3).map((x: any) => x.id);
  if (old.length) await fetch(`${url}/rest/v1/hyperadar_usage?id=in.(${old.join(',')})`, { method: 'DELETE', headers: h }).catch(() => {});
  _cache = { at: Date.now(), data };
  return true;
}
export async function loadContext(): Promise<MarketContextData | null> {
  if (_cache && Date.now() - _cache.at < 6 * 3600e3) return _cache.data;
  const { url, key } = SB(); if (!url || !key) return null;
  try {
    const r = await fetch(`${url}/rest/v1/hyperadar_usage?select=question&result_type=eq.official_context&order=created_at.desc&limit=1`,
      { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: 'no-store' });
    const rows = await r.json();
    const data = rows?.[0]?.question ? JSON.parse(rows[0].question) : null;
    _cache = { at: Date.now(), data };
    return data;
  } catch { return _cache?.data ?? null; }
}

// ---------- Για μια έρευνα: επιλογή κατηγοριών + κάρτα + anchors ----------
const PICK_SYSTEM = `Είσαι ερευνητής αγοράς. Σου δίνεται το θέμα μιας έρευνας και τρεις κατάλογοι επίσημων στατιστικών (κωδικοί με αγγλική περιγραφή):
A) market: κατηγορίες δαπάνης νοικοκυριών (ευρείες)
B) prices: κατηγορίες τιμών (λεπτομερείς)
C) retail: κλάδοι λιανικού εμπορίου
Διάλεξε:
- "market": τον ΕΝΑΝ κωδικό του A που περιέχει το προϊόν/υπηρεσία της έρευνας (το πιο στενό που ταιριάζει), ή null αν δεν ταιριάζει κανένα
- "prices": έως 2 κωδικούς του B, τους πιο ΣΤΕΝΟΥΣ που περιέχουν το προϊόν (π.χ. για κρύο τσάι: αναψυκτικά/μη αλκοολούχα ποτά), ή []
- "retail": τον ΕΝΑΝ κλάδο του C από τον οποίο αγοράζεται ΣΥΝΗΘΩΣ (τυποποιημένα τρόφιμα/ποτά/είδη σπιτιού → μη εξειδικευμένα καταστήματα με κυρίως τρόφιμα = σούπερ μάρκετ· καλλυντικά/φάρμακα → φαρμακεία & καλλυντικά· ρούχα → ρουχισμός· online υπηρεσία/e-shop → ηλεκτρονικό εμπόριο), ή null. Υπηρεσίες (ξενοδοχεία, εστίαση, μεταφορές, εκπαίδευση) → null
- "tourism": true ΜΟΝΟ αν το θέμα αφορά τουρισμό, ξενοδοχεία, εστίαση για επισκέπτες, ενοικιάσεις
- "labels": ελληνικές ΣΥΝΤΟΜΕΣ ονομασίες (2-4 λέξεις, απλά ελληνικά, έως 35 χαρακτήρες) για ΚΑΘΕ κωδικό που διάλεξες, π.χ. {"CP012":"Μη αλκοολούχα ποτά","G4711":"Σούπερ μάρκετ"}
Αν το θέμα είναι γενικό (δεν αφορά συγκεκριμένο προϊόν), δώσε market null και prices [].
JSON: {"market": "...", "prices": ["..."], "retail": "...", "tourism": false, "labels": {"...": "..."}}`;

export type MarketCard = {
  category?: { label: string; meur: number; year: string; per_hh?: number; with_tourists?: boolean; share: number; eu_share?: number; ratio_rich_poor?: number; kids?: number; hbs_year?: string };
  prices?: { month: string; items: { label: string; el: number; eu?: number }[]; total?: { el: number; eu?: number } };
  region?: { name: string; income_index?: number; gdp_index?: number; year?: string; tourism?: { nights: number; change?: number; year: string } };
  retail?: { label: string; el: number; eu?: number; month: string; online?: number };
  tourism?: { nights: number; change?: number; year: string; where: string };
};

const fmtMonth = (m: string) => {
  const [y, mm] = m.split('-'); const M = ['Ιαν.', 'Φεβ.', 'Μαρ.', 'Απρ.', 'Μάιος', 'Ιούν.', 'Ιούλ.', 'Αύγ.', 'Σεπτ.', 'Οκτ.', 'Νοέ.', 'Δεκ.'];
  return mm ? `${M[+mm - 1]} ${y}` : m;
};
const sign = (v: number) => (v > 0 ? '+' : '') + String(Math.round(v * 10) / 10).replace('.', ',');

// Αυτόματη ανανέωση: αν λείπουν ή είναι πάνω από ~35 μέρες παλιά (οι τιμές βγαίνουν κάθε μήνα).
// Τρέχει παράλληλα με την υπόλοιπη έρευνα και έχει όριο χρόνου — αν αργήσει, συνεχίζουμε με ό,τι υπάρχει.
let _refreshing: Promise<MarketContextData | null> | null = null;
async function ensureContext(): Promise<MarketContextData | null> {
  const d = await loadContext();
  const stale = !d || Date.now() - new Date(d.fetched_at).getTime() > 35 * 864e5;
  if (!stale) return d;
  _refreshing ??= refreshContext().then(async (r) => { if (Object.keys(r.data.prices.items).length) { await saveContext(r.data); return r.data; } return null; }).catch(() => null).finally(() => { _refreshing = null; });
  const fresh = await Promise.race([_refreshing, new Promise<null>((res) => setTimeout(() => res(null), 25000))]);
  return fresh ?? d;
}

export async function marketContext(brief: string, region?: string | null): Promise<{ card: MarketCard | null; lines: string[] }> {
  const d = await ensureContext();
  if (!d) return { card: null, lines: [] };
  const cat = (o: Record<string, { l: string }>) => Object.entries(o).map(([k, v]) => `${k} | ${v.l}`).join('\n');
  const j = await llmJson(PICK_SYSTEM, `ΘΕΜΑ: ${brief}\n\nA) market:\n${cat(d.market.items)}\n\nB) prices:\n${cat(d.prices.items)}\n\nC) retail:\n${cat(d.retail.items)}`,
    500, 20000, 0, fx('estimate', process.env.HYPERADAR_ESTIMATE_MODEL || 'gpt-4.1-mini')).catch(() => null);
  const L = (code: string, fallback: string) => String(j?.labels?.[code] ?? fallback).slice(0, 60);
  const card: MarketCard = {};
  const lines: string[] = [];

  // Κατηγορία: μέγεθος αγοράς + ανά νοικοκυριό + πλούσιοι/φτωχοί
  const mk = j?.market && d.market.items[j.market] ? j.market as string : null;
  if (mk) {
    const it = d.market.items[mk];
    // Εστίαση/διαμονή: η δαπάνη στην Ελλάδα περιλαμβάνει και τους τουρίστες → όχι «ανά νοικοκυριό»
    const tour = /^CP11/.test(mk);
    const per = !tour && d.market.households_k ? Math.round((it.meur * 1e6) / (d.market.households_k * 1e3)) : undefined;
    const inc = d.income[mk];
    card.category = { label: L(mk, it.l), meur: it.meur, year: d.market.year, per_hh: per, share: it.share, eu_share: it.eu_share,
      ratio_rich_poor: inc?.ratio, kids: inc?.kids, hbs_year: d.hbs_year };
    if (tour) (card.category as any).with_tourists = true;
    lines.push(`[ΠΛΑΙΣΙΟ ΑΓΟΡΑΣ ${d.market.year}] Καταναλωτική δαπάνη στην κατηγορία «${card.category.label}»: ${it.meur.toLocaleString('el-GR')} εκατ. € τον χρόνο στην Ελλάδα${tour ? ' (μαζί με τους τουρίστες)' : ''}` +
      (per ? ` (≈ ${per} € ανά νοικοκυριό τον χρόνο — ΟΛΗ η δαπάνη του νοικοκυριού στην κατηγορία, για όλα τα μέλη/συνδέσεις, όχι ένα προϊόν/πακέτο)` : '') + ` · ${String(it.share).replace('.', ',')}% της συνολικής κατανάλωσης` + (it.eu_share != null ? ` (ΕΕ ${String(it.eu_share).replace('.', ',')}%)` : '') +
      (inc ? ` · το πλουσιότερο 20% ξοδεύει ${String(inc.ratio).replace('.', ',')} φορές όσο το φτωχότερο 20%` : '') +
      (inc?.kids ? ` · ζευγάρι με παιδιά ≈ ${String(inc.kids).replace('.', ',')}× ζευγάρι χωρίς παιδιά` : ''));
  }

  // Τιμές
  const pcs: string[] = (Array.isArray(j?.prices) ? j.prices : []).map(String).filter((c: string) => d.prices.items[c]).slice(0, 2);
  const tot = d.prices.items.TOTAL;
  if (pcs.length || tot) {
    card.prices = { month: pcs.length ? d.prices.items[pcs[0]].m : (tot?.m ?? d.prices.month), items: pcs.map((c) => ({ label: L(c, d.prices.items[c].l), el: d.prices.items[c].el, eu: d.prices.items[c].eu })),
      total: tot ? { el: tot.el, eu: tot.eu } : undefined };
    if (pcs.length) lines.push(`[ΠΛΑΙΣΙΟ ΑΓΟΡΑΣ ${fmtMonth(card.prices.month)}] Τιμές σε έναν χρόνο: ` +
      card.prices.items.map((x) => `${x.label} ${sign(x.el)}%${x.eu != null ? ` (ΕΕ ${sign(x.eu)}%)` : ''}`).join(' · ') +
      (tot ? ` · γενικός πληθωρισμός Ελλάδας ${sign(tot.el)}% (εναρμονισμένος δείκτης τιμών της Eurostat — διαφέρει από τον εθνικό ΔΤΚ της ΕΛΣΤΑΤ)` : ''));
  }

  // Περιοχή
  const nuts = regionToNuts(region);
  if (nuts) {
    const ii = d.regions.inc[nuts] && d.regions.inc_el ? Math.round((d.regions.inc[nuts] / d.regions.inc_el) * 100) : undefined;
    const gi = d.regions.gdp[nuts] && d.regions.gdp_el ? Math.round((d.regions.gdp[nuts] / d.regions.gdp_el) * 100) : undefined;
    const tn = d.tourism.nights[nuts];
    card.region = { name: NUTS2[nuts], income_index: ii, gdp_index: gi, year: d.regions.year,
      tourism: j?.tourism && tn ? { nights: tn.n, change: tn.prev ? Math.round(((tn.n - tn.prev) / tn.prev) * 1000) / 10 : undefined, year: d.tourism.year } : undefined };
    if (ii || gi) lines.push(`[ΠΛΑΙΣΙΟ ΑΓΟΡΑΣ ${d.regions.year}] Περιφέρεια ${NUTS2[nuts]}: διαθέσιμο εισόδημα ανά κάτοικο ${ii ?? '—'} (Ελλάδα = 100)` + (gi ? `, ΑΕΠ ανά κάτοικο ${gi} (Ελλάδα = 100)` : ''));
  }

  // Λιανική
  const rk = j?.retail && d.retail.items[j.retail] ? j.retail as string : null;
  if (rk) {
    const r = d.retail.items[rk];
    const on = d.retail.items.G4791;
    card.retail = { label: L(rk, r.l), el: r.el, eu: r.eu, month: d.retail.month, online: rk !== 'G4791' && on ? on.el : undefined };
    lines.push(`[ΠΛΑΙΣΙΟ ΑΓΟΡΑΣ ${fmtMonth(d.retail.month)}] Όγκος πωλήσεων λιανικής «${card.retail.label}» σε έναν χρόνο: ${sign(r.el)}%` + (r.eu != null ? ` (ΕΕ ${sign(r.eu)}%)` : '') +
      (card.retail.online != null ? ` · ηλεκτρονικό εμπόριο ${sign(card.retail.online)}%` : ''));
  }

  // Τουρισμός (όλη η χώρα αν δεν δόθηκε περιοχή)
  if (j?.tourism && !card.region?.tourism) {
    const t = d.tourism.nights.EL;
    if (t) card.tourism = { nights: t.n, change: t.prev ? Math.round(((t.n - t.prev) / t.prev) * 1000) / 10 : undefined, year: d.tourism.year, where: 'Ελλάδα' };
  }
  const tt = card.region?.tourism ?? card.tourism;
  if (tt) lines.push(`[ΠΛΑΙΣΙΟ ΑΓΟΡΑΣ ${tt.year}] Διανυκτερεύσεις σε καταλύματα ${card.region?.tourism ? 'στην ' + card.region.name : 'στην Ελλάδα'}: ${String(Math.round(tt.nights / 1e5) / 10).replace('.', ',')} εκατ.` + (tt.change != null ? ` (${sign(tt.change)}% σε έναν χρόνο)` : ''));

  const empty = !card.category && !card.prices?.items.length && !card.region && !card.retail && !card.tourism;
  return { card: empty ? null : card, lines };
}
