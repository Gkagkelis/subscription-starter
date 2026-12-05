// Hyperadar market σε TypeScript — στατιστικά κατηγοριών + θέση τιμής.
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

type Row = { price: number; brand: string; rating: number; reviews: number };
let _cats: Map<string, Row[]> | null = null;

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let cur: string[] = [], field = '', inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQ = false;
      } else field += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === ',') { cur.push(field); field = ''; }
    else if (ch === '\n') { cur.push(field); rows.push(cur); cur = []; field = ''; }
    else if (ch !== '\r') field += ch;
  }
  if (field || cur.length) { cur.push(field); rows.push(cur); }
  return rows;
}

function load(): Map<string, Row[]> {
  if (_cats) return _cats;
  let file = path.join(process.cwd(), 'data', 'products_list.csv');
  let text: string;
  if (fs.existsSync(file)) text = fs.readFileSync(file, 'utf8');
  else text = zlib.gunzipSync(fs.readFileSync(file + '.gz')).toString('utf8');
  const rows = parseCsv(text);
  const header = rows[0].map((h) => h.replace(/^﻿/, ''));
  const iP = header.indexOf('price'), iB = header.indexOf('brand_guess'),
    iR = header.indexOf('rating'), iV = header.indexOf('reviews'), iC = header.indexOf('cat_slug');
  const cats = new Map<string, Row[]>();
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.length < header.length) continue;
    const cat = r[iC];
    if (!cat) continue;
    let arr = cats.get(cat);
    if (!arr) { arr = []; cats.set(cat, arr); }
    arr.push({
      price: Number(r[iP]) || NaN,
      brand: r[iB] || '',
      rating: Number(r[iR]) || NaN,
      reviews: Number(r[iV]) || 0
    });
  }
  _cats = cats;
  return cats;
}

const q = (sorted: number[], p: number) =>
  sorted[Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * p)))];

export function stats(cat: string) {
  const rows = load().get(cat);
  if (!rows) return { status: 'not_found', cat_slug: cat };
  const prices = rows.map((r) => r.price).filter((p) => !Number.isNaN(p)).sort((a, b) => a - b);
  if (prices.length < 10) return { status: 'insufficient_data', cat_slug: cat, n: rows.length };
  const brands = new Map<string, number>();
  for (const r of rows) if (r.brand) brands.set(r.brand, (brands.get(r.brand) ?? 0) + 1);
  const top = Array.from(brands.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const rated = rows.filter((r) => r.reviews >= 10 && !Number.isNaN(r.rating));
  return {
    status: 'ok',
    cat_slug: cat,
    n_products: rows.length,
    price_median: Math.round(q(prices, 0.5) * 100) / 100,
    price_p25: Math.round(q(prices, 0.25) * 100) / 100,
    price_p75: Math.round(q(prices, 0.75) * 100) / 100,
    n_brands: brands.size,
    top_brands: top.map(([brand, n]) => ({ brand, n })),
    // Χάρτης ανταγωνισμού: ανά μάρκα — πλήθος, διάμεση τιμή, μέση βαθμολογία
    brands_detail: Array.from(brands.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([brand, n]) => {
      const br = rows.filter((r) => r.brand === brand);
      const bp = br.map((r) => r.price).filter((p) => !Number.isNaN(p)).sort((a, b) => a - b);
      const brt = br.filter((r) => !Number.isNaN(r.rating) && r.reviews >= 3);
      return {
        brand, n,
        price_median: bp.length ? Math.round(q(bp, 0.5) * 100) / 100 : null,
        rating_mean: brt.length ? Math.round((brt.reduce((a, r) => a + r.rating, 0) / brt.length) * 100) / 100 : null
      };
    }),
    rating_mean: rated.length
      ? Math.round((rated.reduce((a, r) => a + r.rating, 0) / rated.length) * 100) / 100
      : null,
    n_with_reviews: rated.length
  };
}

export function position(cat: string, price: number) {
  const rows = load().get(cat);
  const prices = (rows ?? []).map((r) => r.price).filter((p) => !Number.isNaN(p)).sort((a, b) => a - b);
  if (prices.length < 10) return { status: 'insufficient_data', cat_slug: cat, n: prices.length };
  const below = prices.filter((p) => p < price).length;
  const pct = Math.round((below / prices.length) * 1000) / 10;
  return {
    status: 'ok',
    cat_slug: cat,
    price,
    percentile: pct,
    median: Math.round(q(prices, 0.5) * 100) / 100,
    cheaper_than_pct: Math.round((100 - pct) * 10) / 10,
    n_products: prices.length
  };
}
