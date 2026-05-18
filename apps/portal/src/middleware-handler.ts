import { withSession } from '@fbr/auth';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { getSessionFromRequest } from '@fbr/auth';
import { getCallbackUrl, isProtectedRoute } from './lib/matcher';

function isSessionConfigError(error: unknown): boolean {
  return error instanceof Error && error.message.includes('SESSION_SECRET');
}

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  if (!isProtectedRoute(pathname)) {
    if (pathname === '/login' || pathname === '/esqueci-senha' || pathname === '/reset-password') {
      try {
        const response = NextResponse.next();
        const session = await getSessionFromRequest(request, response);

        if (session) {
          return NextResponse.redirect(new URL('/', request.url));
        }

        return response;
      } catch (error) {
        if (isSessionConfigError(error)) return NextResponse.next();
        throw error;
      }
    }

    return NextResponse.next();
  }

  try {
    const response = await withSession(request);

    if (response.headers.get('location')?.includes('/login')) {
      const loginUrl = new URL('/login', request.url);
      loginUrl.searchParams.set('callbackUrl', getCallbackUrl(request));
      return NextResponse.redirect(loginUrl);
    }

    return response;
  } catch (error) {
    if (isSessionConfigError(error)) {
      const loginUrl = new URL('/login', request.url);
      loginUrl.searchParams.set('callbackUrl', getCallbackUrl(request));
      return NextResponse.redirect(loginUrl);
    }
    throw error;
  }
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
