/** Destino posterior al login/confirmación: solo rutas internas (evita redirecciones abiertas). */
export function safeNext(next: string | null | undefined, fallback = '/'): string {
  if (!next || typeof next !== 'string') return fallback;
  if (!next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\') || next.includes('\n') || next.includes('\r')) {
    return fallback;
  }
  return next;
}

/** Adónde mandar a quien no tiene sesión: /login, con el destino para volver tras entrar (la raíz no se guarda). */
export function loginPathFor(path: string, search: string): string {
  if (path === '/' || path === '' || !path.startsWith('/') || path.startsWith('//')) return '/login';
  const target = path + (search.startsWith('?') ? search : '');
  return safeNext(target, '') ? `/login?next=${encodeURIComponent(target)}` : '/login';
}
