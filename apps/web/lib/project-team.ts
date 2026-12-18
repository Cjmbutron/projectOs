/** Equipo del proyecto: etiquetas de rol y candidatos. Puro (la base decide los permisos de verdad). */
import type { OrgMember } from '@/lib/team';

export interface ProjectRole { id: string; key: string | null; name: string; external_assignable: boolean }
export interface ProjectMemberRow { user_id: string; role_id: string }

export const PROJECT_ROLE_LABEL: Record<string, string> = {
  project_manager: 'Project Manager', team_lead: 'Líder técnico', contributor: 'Colaborador',
  client_stakeholder: 'Cliente / interesado', viewer: 'Visor',
};
export const projectRoleLabel = (r: Pick<ProjectRole, 'key' | 'name'>) => (r.key && PROJECT_ROLE_LABEL[r.key]) || r.name;

/** Roles que se pueden dar a una persona: los externos solo reciben los marcados como asignables a externos. */
export const rolesFor = (roles: ProjectRole[], external: boolean) => roles.filter((r) => !external || r.external_assignable);

/** Miembros activos de la organización que aún no están en el proyecto, separados en internos y externos. */
export function candidates(orgMembers: OrgMember[], inProject: Pick<ProjectMemberRow, 'user_id'>[]) {
  const taken = new Set(inProject.map((m) => m.user_id));
  const free = orgMembers.filter((m) => m.status === 'active' && !taken.has(m.user_id));
  const byName = (a: OrgMember, b: OrgMember) => (a.display_name ?? '').localeCompare(b.display_name ?? '', 'es');
  return {
    internal: free.filter((m) => m.membership_type !== 'external').sort(byName),
    external: free.filter((m) => m.membership_type === 'external').sort(byName),
  };
}

/** Cuántas personas con el rol de Project Manager quedan (para avisar antes de quitar o degradar al último). */
export const managerCount = (members: ProjectMemberRow[], roles: ProjectRole[]) => {
  const pm = roles.find((r) => r.key === 'project_manager')?.id;
  return pm ? members.filter((m) => m.role_id === pm).length : 0;
};

/** Quitar o degradar a esta persona dejaría al proyecto sin Project Manager. */
export function leavesNoManager(members: ProjectMemberRow[], roles: ProjectRole[], userId: string, newRoleId: string | null): boolean {
  const pm = roles.find((r) => r.key === 'project_manager')?.id;
  if (!pm) return false;
  const target = members.find((m) => m.user_id === userId);
  if (!target || target.role_id !== pm || newRoleId === pm) return false;
  return members.filter((m) => m.role_id === pm).length <= 1;
}
