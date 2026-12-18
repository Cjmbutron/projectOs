import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { loginPathFor } from '@/lib/auth/redirect';

const PUBLIC_PREFIXES = ['/login', '/signup', '/auth', '/api/auth/login', '/api/auth/signup', '/olvide-contrasena', '/api/auth/password-reset'];

/** Refresca la sesión en cada petición y redirige a /login si no hay sesión. */
export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => supabaseResponse.cookies.set(name, value, options));
          Object.entries(headers).forEach(([key, value]) => supabaseResponse.headers.set(key, value));
        },
      },
    },
  );

  // No ejecutar nada entre createServerClient y getClaims (puede provocar cierres de sesión aleatorios).
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  const path = request.nextUrl.pathname;

  if (!claims && !PUBLIC_PREFIXES.some((p) => path.startsWith(p))) {
    if (path.startsWith('/api/')) {
      return NextResponse.json({ error: 'not_authenticated' }, { status: 401 });
    }
    const url = request.nextUrl.clone();
    // Conserva el destino (p. ej. el enlace de una invitación) para volver tras iniciar sesión
    const [loginPath, loginQuery = ''] = loginPathFor(path, request.nextUrl.search).split('?');
    url.pathname = loginPath;
    url.search = loginQuery ? `?${loginQuery}` : '';
    return NextResponse.redirect(url);
  }
  return supabaseResponse;
}
