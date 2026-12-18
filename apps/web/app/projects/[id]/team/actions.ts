'use server';
import { redirect } from 'next/navigation';
import { UUID_RE } from '@/lib/http';
import { inviteAndSend } from '@/lib/invite';
import { createClient } from '@/lib/supabase/server';
import { leavesNoManager, type ProjectMemberRow, type ProjectRole } from '@/lib/project-team';
import { parseInviteForm, teamErrorCode } from '@/lib/team';

const back = (project: string, kind: 'error' | 'ok', code: string): never =>
  redirect(`/projects/${project}/team?${kind}=${encodeURIComponent(code)}`);

function ids(fd: FormData, ...names: string[]): string[] {
  const v = names.map((n) => String(fd.get(n) ?? ''));
  if (!v.every((x) => UUID_RE.test(x))) redirect(UUID_RE.test(v[0]) ? `/projects/${v[0]}/team?error=invalid_project_member` : '/projects');
  return v;
}

const code = (e: { message: string; code?: string }) => teamErrorCode(e.message, e.code);
const PM_ERR = ['project_not_found', 'member_not_active', 'role_not_assignable_to_external'];
const pmCode = (e: { message: string; code?: string }) => { const first = e.message.split('\n')[0].trim(); return PM_ERR.includes(first) ? first : code(e); };

/** Evita dejar el proyecto sin Project Manager. La base no lo impide (un admin puede reasignar), por eso se avisa aquí. */
async function guardLastManager(supabase: Awaited<ReturnType<typeof createClient>>, project: string, user: string, newRole: string | null) {
  const [{ data: members }, { data: roles }] = await Promise.all([
    supabase.from('project_members').select('user_id,role_id').eq('project_id', project),
    supabase.from('roles').select('id,key,name,external_assignable').eq('scope', 'project'),
  ]);
  if (leavesNoManager((members ?? []) as ProjectMemberRow[], (roles ?? []) as ProjectRole[], user, newRole)) back(project, 'error', 'last_project_manager');
}

export async function addProjectMember(fd: FormData) {
  const [project, user, role] = ids(fd, 'project', 'user', 'role');
  const supabase = await createClient();
  const { error } = await supabase.rpc('add_project_member', { p_project: project, p_user: user, p_role: role });
  if (error) back(project, 'error', pmCode(error));
  back(project, 'ok', 'added');
}

export async function changeProjectMemberRole(fd: FormData) {
  const [project, user, role] = ids(fd, 'project', 'user', 'role');
  const supabase = await createClient();
  await guardLastManager(supabase, project, user, role);
  const { error } = await supabase.rpc('change_project_member_role', { p_project: project, p_user: user, p_role: role });
  if (error) back(project, 'error', pmCode(error));
  back(project, 'ok', 'role');
}

export async function removeProjectMember(fd: FormData) {
  const [project, user] = ids(fd, 'project', 'user');
  const supabase = await createClient();
  await guardLastManager(supabase, project, user, null);
  const { error } = await supabase.rpc('remove_project_member', { p_project: project, p_user: user });
  if (error) back(project, 'error', pmCode(error));
  back(project, 'ok', 'removed');
}

/** Invita por correo a una persona externa (cliente) y la agrega a este proyecto al aceptar. */
export async function inviteExternal(fd: FormData) {
  const [project, org, projectRole, guestRole] = ids(fd, 'project', 'org', 'projectRole', 'guestRole');
  const f = new FormData();
  f.set('email', String(fd.get('email') ?? '')); f.set('role', guestRole);
  const p = parseInviteForm(f);
  if (!p.ok) back(project, 'error', 'invalid_invite');
  const r = await inviteAndSend(org, (p as { email: string }).email, guestRole, { id: project, roleId: projectRole });
  if (!r.ok) back(project, 'error', r.error);
  back(project, 'ok', 'invited');
}
