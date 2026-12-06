'use client';

import { useRef, useState } from 'react';

// Βίντεο «Πώς δουλεύει» (90″, με αφήγηση): εικόνα + ▶ — παίζει ΜΕ ήχο μόνο όταν το πατήσει ο επισκέπτης
const NEON = '#D9F21C';

export default function HeroVideo({ compact = false }: { compact?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);
  const play = () => {
    setStarted(true);
    setTimeout(() => { ref.current?.play().catch(() => {}); }, 30);
  };
  return (
    <div className={`relative mx-auto w-full overflow-hidden rounded-2xl shadow-xl ${compact ? 'max-w-3xl' : 'max-w-4xl'}`}
      style={{ background: '#141413', aspectRatio: '16 / 9' }}>
      <video ref={ref} src="/hyperadar/hyperadar-video.mp4" poster="/hyperadar/hyperadar-video-poster.jpg"
        preload="none" playsInline controls={started} className="absolute inset-0 h-full w-full" />
      {!started && (
        <button onClick={play} aria-label="Δες το βίντεο" className="group absolute inset-0 flex flex-col items-center justify-end pb-6 sm:pb-10">
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="flex h-16 w-16 items-center justify-center rounded-full shadow-lg transition-transform group-hover:scale-110 sm:h-20 sm:w-20"
              style={{ background: NEON }}>
              <svg viewBox="0 0 24 24" className="ml-1 h-7 w-7 sm:h-8 sm:w-8" fill="#141413"><path d="M8 5v14l11-7z" /></svg>
            </span>
          </span>
          <span className="relative rounded-full px-4 py-1.5 text-xs font-semibold sm:text-sm" style={{ background: 'rgba(20,20,19,0.75)', color: '#fff' }}>
            Δες σε 90 δευτερόλεπτα πώς δουλεύει · με ήχο
          </span>
        </button>
      )}
    </div>
  );
}
