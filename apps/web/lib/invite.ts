import { headers } from 'next/headers';
import { buildInvitationMail, invitationLink, membershipTypeFor, teamErrorCode, type OrgRole } from '@/lib/team';
import { isMailConfigured, sendMail } from '@/lib/mail';
import { createClient } from '@/lib/supabase/server';
import { getAuthUser } from '@/lib/supabase/session';

async function origin(): Promise<string> {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL;
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000';
  return `${h.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https')}://${host}`;
}

export type InviteResult = { ok: true } | { ok: false; error: string };

/** Crea la invitación y envía el correo. Si el correo falla se revoca la invitación: no queda un enlace que nadie recibió.
 *  Con `project` + `projectRoleId` la invitación (a un externo) también lo agrega a ese proyecto al aceptar. */
export async function inviteAndSend(org: string, email: string, roleId: string, project?: { id: string; roleId: string }): Promise<InviteResult> {
  if (!isMailConfigured()) return { ok: false, error: 'mail_not_configured' };
  const supabase = await createClient();
  const [{ data: role }, { data: orgRow }, { data: auth }] = await Promise.all([
    supabase.from('roles').select('id,key,name,is_system').eq('id', roleId).maybeSingle(),
    supabase.from('organizations').select('name').eq('id', org).maybeSingle(),
    getAuthUser(supabase),
  ]);
  if (!role || !orgRow || !auth.user) return { ok: false, error: 'invalid_role' };
  const r = role as OrgRole;
  const { data, error } = await supabase.rpc('invite_member', {
    p_org: org, p_email: email, p_role: roleId, p_membership_type: membershipTypeFor(r),
    ...(project ? { p_project: project.id, p_project_role: project.roleId } : {}),
  });
  if (error) return { ok: false, error: teamErrorCode(error.message, error.code) };
  const inv = (Array.isArray(data) ? data[0] : data) as { invitation_id: string; token: string; expires_at: string } | undefined;
  if (!inv) return { ok: false, error: 'other' };
  const { data: me } = await supabase.from('profiles').select('display_name').eq('id', auth.user.id).maybeSingle();
  const sent = await sendMail(buildInvitationMail({
    to: email, orgName: orgRow.name, inviterName: me?.display_name ?? null, roleName: r.name,
    link: invitationLink(await origin(), inv.token), expiresAt: inv.expires_at,
    timeZone: process.env.APP_TIMEZONE || 'America/La_Paz',
  }));
  if (!sent) {
    await supabase.rpc('revoke_invitation', { p_invitation: inv.invitation_id });
    return { ok: false, error: 'mail_failed' };
  }
  return { ok: true };
}
