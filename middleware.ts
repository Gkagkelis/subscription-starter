import { type NextRequest, NextResponse } from 'next/server';
import { updateSession } from '@/utils/supabase/middleware';

// hyperadar.eu: η αρχική δείχνει τη σελίδα του Hyperadar· οι σελίδες του Noraya δεν ανοίγουν εκεί
const HYPERADAR_ALLOWED = ['/hyperadar', '/simulator', '/api', '/_next', '/favicon'];

export async function middleware(request: NextRequest) {
  const host = (request.headers.get('host') ?? '').toLowerCase();
  if (host.includes('hyperadar')) {
    const path = request.nextUrl.pathname;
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
