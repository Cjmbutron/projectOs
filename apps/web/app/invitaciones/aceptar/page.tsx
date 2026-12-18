import { redirect } from 'next/navigation';
import { messageFor } from '@/lib/errors';
import { teamErrorCode, TOKEN_RE } from '@/lib/team';
import { createClient } from '@/lib/supabase/server';
import { getAuthUser } from '@/lib/supabase/session';

async function accept(formData: FormData) {
  'use server';
  const token = String(formData.get('token') ?? '');
  if (!TOKEN_RE.test(token)) redirect('/invitaciones/aceptar?error=invalid_or_expired_invitation');
  const supabase = await createClient();
  const { error } = await supabase.rpc('accept_invitation', { p_token: token });
  if (error) redirect(`/invitaciones/aceptar?token=${token}&error=${teamErrorCode(error.message, error.code)}`);
  redirect('/projects');
}

/** Aceptar es un botón (POST), no la apertura del enlace: un antivirus o una vista previa del correo no consumen la invitación. */
export default async function AcceptInvitation({ searchParams }: { searchParams: Promise<{ token?: string; error?: string }> }) {
  const sp = await searchParams;
  const token = sp.token && TOKEN_RE.test(sp.token) ? sp.token : null;
  const { data: auth } = await getAuthUser(await createClient());
  return (
    <main className="narrow card">
      <h1>Invitación al equipo</h1>
      {sp.error && <p className="err" role="alert">{messageFor(sp.error)}</p>}
      {sp.error === 'invalid_or_expired_invitation' && auth.user?.email && <p className="hint">Estás con la sesión de {auth.user.email}. Debe ser la misma dirección a la que llegó el correo. Si pediste «Reenviar», solo vale el último enlace.</p>}
      {token ? (
        <form action={accept}>
          <p>Sesión iniciada como <strong>{auth.user?.email ?? 'tu cuenta'}</strong>. Aceptarás la invitación con esta cuenta. Debe usar el mismo correo al que llegó la invitación y estar confirmado.</p>
          <input type="hidden" name="token" value={token} />
          <button>Aceptar invitación</button>
        </form>
      ) : !sp.error && <p className="err" role="alert">{messageFor('invalid_or_expired_invitation')}</p>}
    </main>
  );
}
