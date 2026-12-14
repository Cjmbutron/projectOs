import { describe, expect, it } from 'vitest';
import { candidates, managerCount, projectRoleLabel, rolesFor, type ProjectRole } from '../lib/project-team';
import type { OrgMember } from '../lib/team';

const roles: ProjectRole[] = [
  { id: 'pm', key: 'project_manager', name: 'Project Manager', external_assignable: false },
  { id: 'co', key: 'contributor', name: 'Contributor', external_assignable: true },
  { id: 'cs', key: 'client_stakeholder', name: 'Client', external_assignable: true },
  { id: 'x', key: null, name: 'Propio', external_assignable: false },
];
const m = (id: string, name: string, type = 'internal', status = 'active'): OrgMember =>
  ({ user_id: id, display_name: name, email: null, membership_type: type, role_id: 'r', status, joined_at: '', suspended_at: null });

describe('project-team', () => {
  it('etiqueta en español y cae al nombre del rol propio', () => {
    expect(projectRoleLabel(roles[1])).toBe('Colaborador');
    expect(projectRoleLabel(roles[2])).toBe('Cliente / interesado');
    expect(projectRoleLabel(roles[3])).toBe('Propio');
  });
  it('externos solo reciben roles asignables a externos', () => {
    expect(rolesFor(roles, true).map((r) => r.id)).toEqual(['co', 'cs']);
    expect(rolesFor(roles, false)).toHaveLength(4);
  });
  it('candidatos: activos, fuera del proyecto, separados y ordenados', () => {
    const c = candidates([m('a', 'Zoe'), m('b', 'Ana'), m('c', 'Cli', 'external'), m('d', 'Susp', 'internal', 'suspended'), m('e', 'Ya')], [{ user_id: 'e' }]);
    expect(c.internal.map((x) => x.user_id)).toEqual(['b', 'a']);
    expect(c.external.map((x) => x.user_id)).toEqual(['c']);
  });
  it('cuenta project managers', () => {
    expect(managerCount([{ user_id: 'a', role_id: 'pm' }, { user_id: 'b', role_id: 'co' }], roles)).toBe(1);
    expect(managerCount([], roles)).toBe(0);
  });
});
