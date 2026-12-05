'use client';

import { usePathname } from 'next/navigation';
import type { PropsWithChildren } from 'react';

// Κρύβει το κέλυφος της κύριας εφαρμογής (μπάρα/υποσέλιδο) στις σελίδες του
// Hyperadar Studio, που έχουν δικό τους, λευκό περιβάλλον.
const HIDE_ON = ['/simulator', '/hyperadar'];

export default function ChromeGate({ children, hide }: PropsWithChildren<{ hide?: boolean }>) {
  const p = usePathname() ?? '';
  if (hide) return null;
  if (HIDE_ON.some((x) => p === x || p.startsWith(x + '/'))) return null;
  return <>{children}</>;
}
