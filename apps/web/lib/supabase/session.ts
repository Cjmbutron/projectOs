import type { SupabaseClient } from '@supabase/supabase-js';

export interface SessionUser { id: string; email: string | null }

/**
 * Usuario de la sesión leído de las claims del token (se verifican localmente con las claves públicas de Supabase),
 * sin la llamada de red a Auth que hace `auth.getUser()` en cada pantalla. La autorización real sigue en la base
 * de datos (RLS) y el proxy ya valida el token en cada petición.
 */
export async function getAuthUser(supabase: SupabaseClient): Promise<{ data: { user: SessionUser | null } }> {
  const { data } = await supabase.auth.getClaims();
  const c = data?.claims;
  return { data: { user: c?.sub ? { id: String(c.sub), email: typeof c.email === 'string' ? c.email : null } : null } };
}
