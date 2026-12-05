import type { PropsWithChildren } from 'react';

const NEON = '#D9F21C';
export default function LegalShell({ title, children }: PropsWithChildren<{ title: string }>) {
  return (
    <main className="min-h-screen px-6 py-12" style={{ background: '#FAF7F2', color: '#1F1E1B' }}>
      <div className="mx-auto max-w-3xl">
        <a href="/hyperadar" className="flex w-fit items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg text-lg font-black" style={{ background: NEON, color: '#141413' }}>h</span>
          <span className="text-lg font-bold tracking-tight">hyperadar</span>
        </a>
        <h1 className="mt-10 text-3xl font-semibold" style={{ fontFamily: 'Literata, Georgia, serif' }}>{title}</h1>
        <p className="mt-2 text-xs" style={{ color: '#6B675F' }}>Τελευταία ενημέρωση: 5 Δεκεμβρίου 2026</p>
        <div className="legal mt-8 space-y-5 text-[15px] leading-relaxed">{children}</div>
        <p className="mt-12 text-xs" style={{ color: '#6B675F' }}>Επικοινωνία: <a className="underline" href="mailto:info@viewscope.gr">info@viewscope.gr</a></p>
      </div>
    </main>
  );
}
