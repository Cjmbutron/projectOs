import { redirect } from 'next/navigation';
import { ChangePasswordForm } from '@/components';
import { PageHead } from '@/components/PageHead';
import { createClient } from '@/lib/supabase/server';
import { getAuthUser } from '@/lib/supabase/session';

export default async function Account() {
  const supabase = await createClient();
  const { data: auth } = await getAuthUser(supabase);
  if (!auth.user) redirect('/login');
  const { data: me } = await supabase.from('profiles').select('display_name').eq('id', auth.user.id).maybeSingle();
  return (
    <main>
      <PageHead title="Mi cuenta" sub={auth.user.email ?? undefined} />
      <div className="card">
        <p>{me?.display_name ?? 'Sin nombre'}</p>
      </div>
      <details className="panel" open>
        <summary>Cambiar contraseña</summary>
        <div className="panel-body"><ChangePasswordForm mode="change" /></div>
      </details>
    </main>
  );
}
