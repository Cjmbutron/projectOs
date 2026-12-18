import { NextResponse } from 'next/server';
import { resetRedirect } from '@/lib/auth/password';
import { csrfOk, readJson } from '@/lib/route-utils';
import { createClient } from '@/lib/supabase/server';

/** Pide el correo de restablecimiento. Responde siempre igual: no revela si el correo tiene cuenta. */
export async function POST(request: Request) {
  if (!csrfOk(request)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const body = (await readJson(request)) as { email?: unknown } | null;
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!email || email.length > 254 || !email.includes('@')) return NextResponse.json({ error: 'invalid_request' }, { status: 400 });
  const origin = process.env.NEXT_PUBLIC_SITE_URL || new URL(request.url).origin;
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: resetRedirect(origin) });
  if (error) console.error('[auth] restablecer contraseña:', error.code ?? '', error.status ?? '');
  return NextResponse.json({ ok: true });
}
