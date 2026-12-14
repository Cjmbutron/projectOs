import { redirect } from 'next/navigation';
import { messageFor } from '@/lib/errors';
import { isMailConfigured } from '@/lib/mail';
import { assignableRoles, type OrgMember, INVITATION_STATUS_LABEL, invitationStatus, MEMBER_STATUS_LABEL, MEMBERSHIP_LABEL, type InvitationRow, type OrgRole } from '@/lib/team';
import { createClient } from '@/lib/supabase/server';
import { getAuthUser } from '@/lib/supabase/session';
import { PageHead } from '@/components/PageHead';
import { changeMemberRole, inviteMember, resendInvitation, revokeInvitation, setMemberStatus } from './actions';

const OK_TEXT: Record<string, string> = {
  invited: 'Invitación enviada.', resent: 'Invitación reenviada: el enlace anterior dejó de valer.', revoked: 'Invitación revocada.',
  role: 'Rol actualizado.', suspended: 'Miembro suspendido: ya no puede entrar a la organización.', active: 'Miembro reactivado.',
};

export default async function Team({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: auth }, { data: orgs }] = await Promise.all([getAuthUser(supabase), supabase.from('organizations').select('id,name').order('name')]);
  if (!auth.user) redirect('/login');
  if (!orgs?.length) redirect('/onboarding');
  const org = orgs[0];
  const [{ data: members, error: membersError }, { data: roles }, { data: invs }] = await Promise.all([
    supabase.rpc('list_org_members', { p_org: org.id }),
    supabase.from('roles').select('id,key,name,is_system').eq('scope', 'organization').order('name'),
    supabase.from('invitations').select('id,email,role_id,membership_type,expires_at,accepted_at,revoked_at,created_at').eq('organization_id', org.id).order('created_at', { ascending: false }).limit(50),
  ]);
  const memberList = (members ?? []) as OrgMember[];
  const roleList = (roles ?? []) as OrgRole[];
  const roleName = new Map(roleList.map((r) => [r.id, r.name]));
  const me = memberList.find((m) => m.user_id === auth.user!.id);
  const myKey = roleList.find((r) => r.id === me?.role_id)?.key ?? null;
  // La base decide de verdad; esto solo evita mostrar botones que fallarían
  const canManage = myKey === 'owner' || myKey === 'admin';
  const iAmOwner = myKey === 'owner';
  const mailReady = isMailConfigured();
  const nowIso = new Date().toISOString();
  const tz = process.env.APP_TIMEZONE || 'America/La_Paz';
  const day = (iso: string) => new Intl.DateTimeFormat('es-BO', { dateStyle: 'medium', timeZone: tz }).format(new Date(iso));
  const pending = ((invs ?? []) as InvitationRow[]);
  return (
    <main>
      <PageHead title="Equipo" sub={org.name} />
      {sp.error && <p className="err" role="alert">{messageFor(sp.error)}</p>}
      {sp.ok && OK_TEXT[sp.ok] && <p className="okmsg" role="status">{OK_TEXT[sp.ok]}</p>}
      {membersError ? <p className="err" role="alert">{messageFor('forbidden')}</p> : (
        <div className="card flush">
          <table className="acts"><thead><tr><th>Nombre</th><th>Correo</th><th>Tipo</th><th>Rol</th><th>Estado</th></tr></thead>
            <tbody>{memberList.map((m) => {
              const mine = m.user_id === auth.user!.id;
              const options = assignableRoles(roleList, m.membership_type === 'external' ? 'external' : 'internal', iAmOwner);
              return (
                <tr key={m.user_id}>
                  <td data-l="Nombre">{m.display_name ?? '—'}{mine && <span className="hint"> (tú)</span>}</td>
                  <td data-l="Correo">{m.email ?? '—'}</td>
                  <td data-l="Tipo">{MEMBERSHIP_LABEL[m.membership_type] ?? m.membership_type}</td>
                  <td data-l="Rol">{canManage && !mine ? (
                    <form action={changeMemberRole} className="inline-form">
                      <input type="hidden" name="org" value={org.id} /><input type="hidden" name="user" value={m.user_id} />
                      <select name="role" defaultValue={m.role_id} aria-label={`Rol de ${m.display_name ?? 'miembro'}`}>
                        {options.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                        {!options.some((r) => r.id === m.role_id) && <option value={m.role_id}>{roleName.get(m.role_id) ?? 'Rol'}</option>}
                      </select>
                      <button className="secondary">Guardar</button>
                    </form>) : (roleName.get(m.role_id) ?? '—')}</td>
                  <td data-l="Estado">{MEMBER_STATUS_LABEL[m.status] ?? m.status}
                    {canManage && !mine && (
                      <form action={setMemberStatus} className="inline-form">
                        <input type="hidden" name="org" value={org.id} /><input type="hidden" name="user" value={m.user_id} />
                        <input type="hidden" name="status" value={m.status === 'active' ? 'suspended' : 'active'} />
                        <button className="secondary">{m.status === 'active' ? 'Suspender' : 'Reactivar'}</button>
                      </form>)}
                  </td>
                </tr>
              );
            })}</tbody></table>
        </div>
      )}
      {canManage && (
        <details className="panel" open={!!sp.error && ['invalid_invite', 'mail_not_configured', 'mail_failed', 'already_member'].includes(sp.error)}>
          <summary>Invitar a una persona</summary>
          <div className="panel-body">
            {!mailReady && <p className="hint" role="status">Las invitaciones se activan cuando se configure el correo (SMTP). Mientras tanto no se pueden enviar: ver «Correo de invitaciones» en docs/despliegue-vercel.md.</p>}
            <form action={inviteMember}>
              <input type="hidden" name="org" value={org.id} />
              <label htmlFor="email">Correo</label><input id="email" name="email" type="email" required maxLength={254} disabled={!mailReady} />
              <label htmlFor="role">Rol en la organización</label>
              <select id="role" name="role" required disabled={!mailReady} defaultValue={roleList.find((r) => r.key === 'member')?.id}>
                {assignableRoles(roleList, 'any', iAmOwner).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
              <p className="hint">«Invitado externo» es para personas ajenas a tu organización (clientes): solo ven los proyectos a los que las agregues.</p>
              <button disabled={!mailReady}>Enviar invitación</button>
            </form>
          </div>
        </details>
      )}
      {canManage && pending.length > 0 && (
        <details className="panel">
          <summary>Invitaciones ({pending.filter((i) => invitationStatus(i, nowIso) === 'pending').length} pendientes)</summary>
          <div className="panel-body">
            <table className="acts"><thead><tr><th>Correo</th><th>Rol</th><th>Estado</th><th>Vence</th><th></th></tr></thead>
              <tbody>{pending.map((i) => {
                const st = invitationStatus(i, nowIso);
                return (
                  <tr key={i.id}>
                    <td data-l="Correo">{i.email}</td>
                    <td data-l="Rol">{roleName.get(i.role_id) ?? '—'}</td>
                    <td data-l="Estado">{INVITATION_STATUS_LABEL[st]}</td>
                    <td data-l="Vence">{st === 'pending' || st === 'expired' ? day(i.expires_at) : '—'}</td>
                    <td>{(st === 'pending' || st === 'expired') && (
                      <span className="row">
                        <form action={resendInvitation} className="inline-form"><input type="hidden" name="invitation" value={i.id} /><button className="secondary" disabled={!mailReady}>Reenviar</button></form>
                        {st === 'pending' && <form action={revokeInvitation} className="inline-form"><input type="hidden" name="invitation" value={i.id} /><button className="secondary">Revocar</button></form>}
                      </span>)}</td>
                  </tr>
                );
              })}</tbody></table>
          </div>
        </details>
      )}
    </main>
  );
}
