import { type NextRequest, NextResponse } from 'next/server';
import { updateSession } from '@/utils/supabase/middleware';
import { hyperadarRoute } from '@/lib/hyperadar/publicRoutes';
import { isLive } from '@/lib/hyperadar/liveEnv';

// hyperadar.eu: η αρχική δείχνει τη σελίδα του Hyperadar· οι σελίδες του Noraya δεν ανοίγουν εκεί
const HYPERADAR_ALLOWED = ['/hyperadar', '/simulator', '/api', '/_next', '/favicon'];

// Πρόβα λανσαρίσματος: ΜΟΝΟ εκτός παραγωγής, ένα deployment προεπισκόπησης μπορεί να συμπεριφερθεί σαν hyperadar.eu
const forceHyperadarHost = () => !isLive() && process.env.HYPERADAR_FORCE_HOST === '1';

export async function middleware(request: NextRequest) {
  const host = (request.headers.get('host') ?? '').toLowerCase();
  if (host.includes('hyperadar') || forceHyperadarHost()) {
    const path = request.nextUrl.pathname;
    // HYPERADAR 2027: κανονικά URLs / redirects / robots / sitemap — μόνο με NEXT_PUBLIC_HYPERADAR_2027_PUBLIC=1 (αλλιώς τίποτα δεν αλλάζει)
    const r = hyperadarRoute(path);
    if (r.kind === 'rewrite') { const url = request.nextUrl.clone(); url.pathname = r.to; return NextResponse.rewrite(url); }
    if (r.kind === 'redirect') { const url = request.nextUrl.clone(); url.pathname = r.to; return NextResponse.redirect(url, r.status); }
    if (path === '/') {
      const url = request.nextUrl.clone();
      url.pathname = '/hyperadar';
      return NextResponse.rewrite(url);
    }
    if (!HYPERADAR_ALLOWED.some((p) => path === p || path.startsWith(p + '/') || path.startsWith(p))) {
      const url = request.nextUrl.clone();
      url.pathname = '/';
      return NextResponse.redirect(url);
    }
  }
  return await updateSession(request);
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - images - .svg, .png, .jpg, .jpeg, .gif, .webp
     * Feel free to modify this pattern to include more paths.
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|mp4)$).*)'
  ]
};
