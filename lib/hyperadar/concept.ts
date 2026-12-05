// Hyperadar «Νέο προϊόν»: γείωση ενός concept στα δεδομένα.
// Κατηγορία & τιμές από την αγορά (products) + ετοιμότητα κοινού από τις έρευνες.
// Κανένα νούμερο δεν εφευρίσκεται: ό,τι δεν βρεθεί, δηλώνεται.

import { ask } from './engine';
import { stats, position } from './market';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

// --- Μεταγραφή ελληνικών σε greeklish για ταίριασμα με τα cat_slug ---
const DIGRAPHS: [string, string][] = [
  ['μπ', 'mp'], ['ντ', 'nt'], ['γκ', 'gk'], ['γγ', 'ng'], ['τσ', 'ts'], ['τζ', 'tz'],
  ['ου', 'ou'], ['αι', 'ai'], ['ει', 'ei'], ['οι', 'oi'], ['αυ', 'au'], ['ευ', 'eu']
];
const SINGLE: Record<string, string> = {
  α: 'a', β: 'v', γ: 'g', δ: 'd', ε: 'e', ζ: 'z', η: 'i', θ: 'th', ι: 'i', κ: 'k',
  λ: 'l', μ: 'm', ν: 'n', ξ: 'ks', ο: 'o', π: 'p', ρ: 'r', σ: 's', ς: 's', τ: 't',
  υ: 'y', φ: 'f', χ: 'ch', ψ: 'ps', ω: 'o'
};
function deaccent(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}
export function translit(word: string): string[] {
  let w = deaccent(word);
  for (const [g, l] of DIGRAPHS) w = w.split(g).join(l);
  let out = '';
  for (const ch of w) out += SINGLE[ch] ?? ch;
  const variants = [out];
  if (out.includes('ch')) variants.push(out.split('ch').join('x'));
  if (out.includes('y')) variants.push(out.split('y').join('u'));
  return variants;
}

const SYNONYMS: Record<string, string> = {
  mpyra: 'Mpyres', mpyres: 'Mpyres',
  kolonia: 'aromata', aroma: 'aromata', aromata: 'aromata'
};

let _slugs: { slug: string; norm: string; n: number }[] | null = null;
function loadSlugs() {
  if (_slugs) return _slugs;
  let file = path.join(process.cwd(), 'data', 'products_list.csv');
  const text = fs.existsSync(file)
    ? fs.readFileSync(file, 'utf8')
    : zlib.gunzipSync(fs.readFileSync(file + '.gz')).toString('utf8');
  const counts = new Map<string, number>();
  const lines = text.split('\n');
  const header = lines[0].split(',');
  // cat_slug είναι η προτελευταία στήλη — αλλά λόγω κομμάτων στα ονόματα,
  // παίρνουμε από το τέλος: cat_url τελευταία, cat_slug προτελευταία.
  for (let i = 1; i < lines.length; i++) {
    const row = lines[i];
    if (!row) continue;
    const parts = row.split(',');
    const slug = parts[parts.length - 2];
    if (!slug || slug.includes('"') || slug.includes('http')) continue;
    counts.set(slug, (counts.get(slug) ?? 0) + 1);
  }
  _slugs = Array.from(counts.entries()).map(([slug, n]) => ({
    slug,
    norm: slug.toLowerCase().replace(/[-_]/g, ''),
    n
  }));
  return _slugs;
}

export function findCategory(description: string) {
  const words = deaccent(description)
    .replace(/[^a-zα-ωά-ώ ]/gi, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4);
  const slugs = loadSlugs();
  // Ανά κατηγορία: πόσες ΔΙΑΦΟΡΕΤΙΚΕΣ λέξεις πιάνει, αν πιάνει την ΤΕΛΕΥΤΑΙΑ
  // λέξη (στα ελληνικά η τελευταία λέξη είναι συνήθως το «πεδίο»:
  // «λιχουδιές ΣΚΥΛΩΝ»), και βαθμός για ισοπαλίες.
  const scored = new Map<string, number>();
  const wordHits = new Map<string, Set<number>>();
  const lastHit = new Set<string>();
  words.forEach((w, wi) => {
    for (const t of translit(w)) {
      const syn = SYNONYMS[t];
      if (syn) {
        scored.set(syn, (scored.get(syn) ?? 0) + 10);
        if (!wordHits.has(syn)) wordHits.set(syn, new Set());
        wordHits.get(syn)!.add(wi);
        if (wi === words.length - 1) lastHit.add(syn);
        continue;
      }
      if (t.length < 4) continue;
      const stem = t.slice(0, Math.max(4, t.length - 2));
      for (const s of slugs) {
        if (s.norm.includes(stem) || stem.includes(s.norm)) {
          scored.set(s.slug, (scored.get(s.slug) ?? 0) + stem.length + Math.min(s.n, 50) / 50);
          if (!wordHits.has(s.slug)) wordHits.set(s.slug, new Set());
          wordHits.get(s.slug)!.add(wi);
          if (wi === words.length - 1) lastHit.add(s.slug);
        }
      }
    }
  });
  const ranked = Array.from(scored.entries()).sort((a, b) => {
    const la = lastHit.has(a[0]) ? 1 : 0, lb = lastHit.has(b[0]) ? 1 : 0;
    if (la !== lb) return lb - la;
    const wa = wordHits.get(a[0])?.size ?? 0, wb = wordHits.get(b[0])?.size ?? 0;
    if (wa !== wb) return wb - wa;
    return b[1] - a[1];
  });
  return {
    category: ranked[0]?.[0] ?? null,
    alternatives: ranked.slice(1, 4).map(([s]) => s)
  };
}

export type ConceptQuery = {
  description: string;
  price?: number;
  age?: number[];
  sex?: number[];
  edu?: number[];
  urban?: number[];
  years?: [number, number];
};

export function prettyCat(slug: string | null): string | null {
  if (!slug) return slug;
  return slug.split('-').map(w => w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w).join(' ');
}

export function concept(q: ConceptQuery, forced?: string | null) {
  const auto = findCategory(q.description ?? '');
  const category = forced === undefined ? auto.category : forced;
  const alternatives = auto.alternatives;
  const years = q.years ?? [2015, 2025];
  const aud = { age: q.age, sex: q.sex, edu: q.edu, urban: q.urban, years };

  const market: any = category ? stats(category) : null;
  const pricePos: any =
    category && q.price != null && !Number.isNaN(q.price) ? position(category, q.price) : null;

  // Ερωτηματολόγιο — μόνο μεταβλητές που ΥΠΑΡΧΟΥΝ, καθεμία με relevance
  const dn = q.description.toLowerCase();
  const qvars: { var: string; text: string; relevance: 'exact' | 'close' }[] = [
    { var: 'bills', text: 'Πόσο άνετα τα βγάζει πέρα οικονομικά το κοινό σου;', relevance: 'exact' },
    { var: 'economy', text: 'Πώς κρίνει την κατάσταση της οικονομίας;', relevance: 'exact' },
    { var: 'dem_sat_gr', text: 'Πόσο ικανοποιημένο είναι γενικά (κλίμα διάθεσης);', relevance: 'close' }
  ];
  if (/βιολογ|οικολογ|πρασιν|βιωσιμ|eco|bio/.test(dn))
    qvars.push({ var: 'eu_climate', text: 'Θεωρεί το κλίμα σημαντικό ζήτημα;', relevance: 'exact' });
  if (/εισαγ|ξενο|import|ελληνικ/.test(dn))
    qvars.push({ var: 'currency', text: 'Στάση απέναντι στο ευρώ/εγχώριο;', relevance: 'close' });
  const battery: any[] = qvars.map((qq) => ({
    question: qq.text,
    relevance: qq.relevance,
    ...ask({ var: qq.var, ...aud })
  }));

  // Συνολικό σκορ βεβαιότητας — από το ΤΙ βρέθηκε, όχι από αέρα
  let conf = 35;
  if (category) conf += 20;
  if (market && market.status === 'ok') conf += 10;
  for (const b of battery) {
    if (b.status === 'ok' && b.type === 'measured') conf += b.n >= 1000 ? 8 : 4;
    else if (b.status === 'ok') conf += 2;
  }
  if (pricePos && pricePos.status === 'ok') conf += 5;
  const confidence = Math.min(95, conf);
  const confidence_label = confidence >= 75 ? 'Ισχυρή' : confidence >= 55 ? 'Καλή' : 'Κατευθυντική';

  const lines: string[] = [];
  if (market && market.status === 'ok') {
    lines.push(
      `Κατηγορία «${market.cat_slug}»: ${market.n_products} προϊόντα στην αγορά, διάμεση τιμή ${market.price_median}€ (τυπικό εύρος ${market.price_p25}–${market.price_p75}€), ${market.n_brands} μάρκες.`
    );
  } else if (category) {
    lines.push(`Βρέθηκε κατηγορία «${category}» αλλά με λίγα προϊόντα για αξιόπιστα στατιστικά.`);
  } else {
    lines.push('Δεν αναγνωρίστηκε κατηγορία αγοράς από την περιγραφή — δοκίμασε πιο συγκεκριμένη λέξη προϊόντος.');
  }
  if (pricePos && pricePos.status === 'ok') {
    lines.push(
      `Η τιμή σου ${pricePos.price}€ πέφτει στο ${pricePos.percentile}ο εκατοστημόριο της κατηγορίας — πιο ακριβή από το ${pricePos.percentile}% των προϊόντων.`
    );
  }
  for (const b of battery) {
    if (b.status === 'ok') {
      const tag = b.type === 'measured' ? `ΜΕΤΡΗΜΕΝΟ n=${b.n}` : `ΜΟΝΤΕΛΟ ±${b.error_margin}`;
      lines.push(`${b.label}: ${b.value}% στο κοινό σου [${tag}].`);
    }
  }

  let advice: { text: string; action?: object } | null = null;
  if (pricePos && pricePos.status === 'ok' && market && market.status === 'ok') {
    if (pricePos.percentile >= 70)
      advice = {
        text: `Η τιμή σου είναι στο ακριβό ${Math.round(pricePos.percentile)}% της κατηγορίας. Δοκίμασε τη διάμεση (${market.price_median}€) για σύγκριση.`,
        action: { description: q.description, price: market.price_median, ...aud }
      };
    else if (pricePos.percentile <= 25)
      advice = {
        text: `Είσαι στο φθηνό άκρο (${pricePos.percentile}ο εκατοστημόριο) — περιθώριο να ανέβεις προς τη διάμεση (${market.price_median}€) χωρίς να χάσεις ανταγωνιστικότητα.`,
        action: { description: q.description, price: market.price_median, ...aud }
      };
  }
  if (!advice) {
    const bills = battery[0];
    if (bills.status === 'ok' && bills.value >= 30)
      advice = {
        text: `Το ${bills.value}% του κοινού σου δυσκολεύεται με τους λογαριασμούς — η τιμή θα κρίνει πολλά.${pricePos && pricePos.status === 'ok' ? '' : ' Δώσε τιμή για να δεις τη θέση της στην κατηγορία.'}`
      };
  }

  return {
    category,
    category_label: prettyCat(category),
    confidence,
    confidence_label,
    alternatives,
    market,
    price_position: pricePos,
    audience: battery,
    narrative: lines.join(' '),
    advice,
    disclaimer: 'Συνθετική εκτίμηση βασισμένη σε ιστορικά δεδομένα ερευνών και ανοιχτά δεδομένα αγοράς'
  };
}
