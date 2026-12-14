import { redirect } from 'next/navigation';
import { messageFor } from '@/lib/errors';
import { teamErrorCode, TOKEN_RE } from '@/lib/team';
import { createClient } from '@/lib/supabase/server';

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
  return (
    <main className="narrow card">
      <h1>Invitación al equipo</h1>
      {sp.error && <p className="err" role="alert">{messageFor(sp.error)}</p>}
      {token ? (
        <form action={accept}>
          <p>Aceptarás la invitación con la cuenta con la que iniciaste sesión. Debe usar el mismo correo al que llegó la invitación y estar confirmado.</p>
          <input type="hidden" name="token" value={token} />
          <button>Aceptar invitación</button>
        </form>
      ) : !sp.error && <p className="err" role="alert">{messageFor('invalid_or_expired_invitation')}</p>}
    </main>
  );
}
