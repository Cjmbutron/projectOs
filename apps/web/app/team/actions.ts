'use server';
import { redirect } from 'next/navigation';
import { inviteAndSend } from '@/lib/invite';
import { parseInviteForm, teamErrorCode } from '@/lib/team';
import { createClient } from '@/lib/supabase/server';
import { getAuthUser } from '@/lib/supabase/session';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const back = (kind: 'error' | 'ok', code: string): never => redirect(`/team?${kind}=${encodeURIComponent(code)}`);

async function send(org: string, email: string, roleId: string): Promise<void> {
  const r = await inviteAndSend(org, email, roleId);
  if (!r.ok) back('error', r.error);
}

export async function inviteMember(formData: FormData) {
  const org = String(formData.get('org') ?? '');
  const p = parseInviteForm(formData);
  if (!UUID.test(org) || !p.ok) back('error', 'invalid_invite');
  await send(org, (p as { email: string }).email, (p as { roleId: string }).roleId);
  back('ok', 'invited');
}

export async function resendInvitation(formData: FormData) {
  const id = String(formData.get('invitation') ?? '');
  if (!UUID.test(id)) back('error', 'invalid_invite');
  const supabase = await createClient();
  const { data: inv } = await supabase.from('invitations').select('organization_id,email,role_id,accepted_at,revoked_at').eq('id', id).maybeSingle();
  if (!inv || inv.accepted_at || inv.revoked_at) back('error', 'invitation_not_pending');
  await send(inv!.organization_id, inv!.email, inv!.role_id);
  back('ok', 'resent');
}

export async function revokeInvitation(formData: FormData) {
  const id = String(formData.get('invitation') ?? '');
  if (!UUID.test(id)) back('error', 'invalid_invite');
  const supabase = await createClient();
  const { error } = await supabase.rpc('revoke_invitation', { p_invitation: id });
  if (error) back('error', teamErrorCode(error.message, error.code));
  back('ok', 'revoked');
}

async function notSelf(userId: string) {
  const supabase = await createClient();
  const { data: auth } = await getAuthUser(supabase);
  if (auth.user?.id === userId) back('error', 'cannot_change_self');
  return supabase;
}

export async function changeMemberRole(formData: FormData) {
  const org = String(formData.get('org') ?? ''), user = String(formData.get('user') ?? ''), role = String(formData.get('role') ?? '');
  if (!UUID.test(org) || !UUID.test(user) || !UUID.test(role)) back('error', 'invalid_role');
  const supabase = await notSelf(user);
  const { error } = await supabase.rpc('change_member_role', { p_org: org, p_user: user, p_role: role });
  if (error) back('error', teamErrorCode(error.message, error.code));
  back('ok', 'role');
}

export async function setMemberStatus(formData: FormData) {
  const org = String(formData.get('org') ?? ''), user = String(formData.get('user') ?? ''), status = String(formData.get('status') ?? '');
  if (!UUID.test(org) || !UUID.test(user) || !['active', 'suspended'].includes(status)) back('error', 'invalid_status');
  const supabase = await notSelf(user);
  const { error } = await supabase.rpc('set_member_status', { p_org: org, p_user: user, p_status: status });
  if (error) back('error', teamErrorCode(error.message, error.code));
  back('ok', status);
}
