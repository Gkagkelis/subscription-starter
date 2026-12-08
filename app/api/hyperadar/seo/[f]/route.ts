// HYPERADAR 2027 — robots.txt / sitemap.xml για το hyperadar.eu (το middleware κάνει rewrite ΜΟΝΟ στο Στάδιο Α).
// Χωρίς NEXT_PUBLIC_HYPERADAR_2027_PUBLIC=1 → 404 (καμία αλλαγή στη σημερινή συμπεριφορά). Δεν αφορά ποτέ τον host του Noraya.
import { NextRequest, NextResponse } from 'next/server';
import { publicMode, robotsTxt, sitemapXml } from '@/lib/hyperadar/publicRoutes';

export const dynamic = 'force-static';
export const revalidate = 86400;

export function generateStaticParams() { return [{ f: 'robots' }, { f: 'sitemap' }]; }

export async function GET(_req: NextRequest, { params }: { params: { f: string } }) {
  if (!publicMode()) return new NextResponse('Not found', { status: 404 });
  if (params.f === 'robots') return new NextResponse(robotsTxt(), { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
  if (params.f === 'sitemap') {
    const lastmod = (process.env.VERCEL_GIT_COMMIT_SHA ? new Date() : new Date('2026-12-08')).toISOString().slice(0, 10);
    return new NextResponse(sitemapXml(lastmod), { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
  }
  return new NextResponse('Not found', { status: 404 });
}
