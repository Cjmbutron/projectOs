import { NextResponse } from 'next/server';
import { handleLogin } from '@/lib/auth/login';
import { validateNewPassword } from '@/lib/auth/password';
import { csrfOk, readJson } from '@/lib/route-utils';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { getAuthUser } from '@/lib/supabase/session';

/**
 * Cambia la contraseña. Con `current` (Mi cuenta) comprueba la actual con el mismo bloqueo por intentos que el inicio de sesión.
 * Sin `current` solo vale desde «/restablecer», con la sesión que abrió el enlace del correo.
 */
export async function POST(request: Request) {
  if (!csrfOk(request)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const body = ((await readJson(request)) ?? {}) as Record<string, unknown>;
  const supabase = await createClient();
  const { data: auth } = await getAuthUser(supabase);
  if (!auth.user?.email) return NextResponse.json({ error: 'not_authenticated' }, { status: 401 });
  const hasCurrent = body.mode !== 'reset';
  const current = typeof body.current === 'string' ? body.current : '';
  const v = validateNewPassword({ current: hasCurrent ? current : null, next: body.next, confirm: body.confirm });
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });

  if (hasCurrent) {
    const admin = createAdminClient();
    const asDate = (x: unknown) => (typeof x === 'string' ? new Date(x) : null);
    const r = await handleLogin({
      lockUntil: async (email) => { const { data, error } = await admin.rpc('login_lock_until', { p_email: email }); if (error) throw new Error(error.code); return asDate(data); },
      record: async (email, ok) => { const { data, error } = await admin.rpc('record_login_attempt', { p_email: email, p_succeeded: ok }); if (error) throw new Error(error.code); return asDate(data); },
      signIn: async (email, password) => {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        return error ? { ok: false, reason: error.code === 'invalid_credentials' ? 'invalid_credentials' : 'other' } : { ok: true };
      },
      now: () => new Date(),
    }, { email: auth.user.email, password: current });
    if (r.status !== 200) {
      const error = r.body.error === 'invalid_credentials' ? 'wrong_current_password' : r.body.error;
      return NextResponse.json({ ...r.body, error }, { status: r.status, headers: r.headers });
    }
  }
  const { error } = await supabase.auth.updateUser({ password: v.next });
  if (error) return NextResponse.json({ error: error.code === 'same_password' ? 'same_password' : error.code === 'weak_password' ? 'weak_password' : 'other' }, { status: 400 });
  return NextResponse.json({ ok: true });
}
