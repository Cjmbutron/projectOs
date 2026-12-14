import { notFound } from 'next/navigation';
import { ProjectNav } from '@/components/ProjectNav';
import { messageFor } from '@/lib/errors';
import { UUID_RE } from '@/lib/http';
import { isMailConfigured } from '@/lib/mail';
import { candidates, projectRoleLabel, rolesFor, type ProjectMemberRow, type ProjectRole } from '@/lib/project-team';
import { createClient } from '@/lib/supabase/server';
import { MEMBERSHIP_LABEL, type OrgMember } from '@/lib/team';
import { addProjectMember, changeProjectMemberRole, inviteExternal, removeProjectMember } from './actions';

const OK_TEXT: Record<string, string> = {
  added: 'Persona agregada al proyecto.', role: 'Rol actualizado.', removed: 'Persona quitada del proyecto.',
  invited: 'Invitación enviada: la persona entrará a este proyecto cuando la acepte.',
};
const GUEST_ROLE_ID = '10000000-0000-0000-0000-000000000008';

export default async function ProjectTeam({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: project }, { data: canManage }, { data: members }, { data: roles }] = await Promise.all([
    supabase.from('projects').select('id,code,name,organization_id').eq('id', id).maybeSingle(),
    supabase.rpc('can_manage_project_members', { p_project: id }),
    supabase.from('project_members').select('user_id,role_id').eq('project_id', id),
    supabase.from('roles').select('id,key,name,external_assignable').eq('scope', 'project').order('name'),
  ]);
  if (!project) notFound();
  const memberRows = (members ?? []) as ProjectMemberRow[];
  const roleList = (roles ?? []) as ProjectRole[];
  const userIds = memberRows.map((m) => m.user_id);
  const [{ data: profs }, { data: orgMembers }] = await Promise.all([
    userIds.length ? supabase.from('profiles').select('id,display_name').in('id', userIds) : Promise.resolve({ data: [] as { id: string; display_name: string | null }[] }),
    canManage ? supabase.rpc('list_org_members', { p_org: project.organization_id }) : Promise.resolve({ data: [] }),
  ]);
  const orgList = (orgMembers ?? []) as OrgMember[];
  const nameOf = new Map((profs ?? []).map((p) => [p.id as string, (p.display_name as string) || 'Sin nombre']));
  const typeOf = new Map(orgList.map((m) => [m.user_id, m.membership_type]));
  const roleById = new Map(roleList.map((r) => [r.id, r]));
  const cand = candidates(orgList, memberRows);
  const mailReady = isMailConfigured();
  const rows = [...memberRows].sort((a, b) => (nameOf.get(a.user_id) ?? '').localeCompare(nameOf.get(b.user_id) ?? '', 'es'));
  const pmId = roleList.find((r) => r.key === 'project_manager')?.id;
  const pmCount = memberRows.filter((m) => m.role_id === pmId).length;
  const defaultRole = (list: ProjectRole[], key: string) => list.find((r) => r.key === key)?.id;
  const internalRoles = rolesFor(roleList, false), externalRoles = rolesFor(roleList, true);
  return (
    <main>
      <ProjectNav id={id} code={project.code} name={project.name} current="team" />
      {sp.error && <p className="err" role="alert">{messageFor(sp.error)}</p>}
      {sp.ok && OK_TEXT[sp.ok] && <p className="okmsg" role="status">{OK_TEXT[sp.ok]}</p>}
      <div className="card flush">
        <table className="acts"><thead><tr><th>Nombre</th><th>Rol en el proyecto</th>{canManage && <th></th>}</tr></thead>
          <tbody>{rows.length === 0 && <tr><td colSpan={3}>Este proyecto aún no tiene miembros.</td></tr>}
            {rows.map((m) => {
              const external = typeOf.get(m.user_id) === 'external';
              const options = rolesFor(roleList, external);
              const current = roleById.get(m.role_id);
              const lastPm = m.role_id === pmId && pmCount <= 1;
              return (
                <tr key={m.user_id}>
                  <td data-l="Nombre">{nameOf.get(m.user_id) ?? 'Sin nombre'}{external && <span className="hint"> ({MEMBERSHIP_LABEL.external})</span>}</td>
                  <td data-l="Rol">{canManage ? (
                    <form action={changeProjectMemberRole} className="inline-form">
                      <input type="hidden" name="project" value={id} /><input type="hidden" name="user" value={m.user_id} />
                      <select name="role" defaultValue={m.role_id} aria-label={`Rol de ${nameOf.get(m.user_id) ?? 'miembro'}`}>
                        {options.map((r) => <option key={r.id} value={r.id}>{projectRoleLabel(r)}</option>)}
                        {!options.some((r) => r.id === m.role_id) && <option value={m.role_id}>{current ? projectRoleLabel(current) : 'Rol'}</option>}
                      </select>
                      <button className="secondary">Guardar</button>
                    </form>) : (current ? projectRoleLabel(current) : '—')}</td>
                  {canManage && <td>
                    <form action={removeProjectMember} className="inline-form">
                      <input type="hidden" name="project" value={id} /><input type="hidden" name="user" value={m.user_id} />
                      <button className="secondary">Quitar</button>
                    </form>
                    {lastPm && <span className="hint"> Es el único Project Manager.</span>}
                  </td>}
                </tr>);
            })}</tbody></table>
      </div>
      {!canManage && <p className="hint">Solo el Project Manager y los administradores pueden cambiar el equipo del proyecto.</p>}
      {canManage && (
        <>
          <details className="panel" open={sp.error === 'member_not_active' || sp.error === 'role_not_assignable_to_external'}>
            <summary>Agregar a alguien de la organización</summary>
            <div className="panel-body">
              {cand.internal.length === 0 && cand.external.length === 0 && <p className="hint">Todas las personas activas de la organización ya están en este proyecto.</p>}
              {cand.internal.length > 0 && (
                <form action={addProjectMember}>
                  <input type="hidden" name="project" value={id} />
                  <label htmlFor="u-int">Persona</label>
                  <select id="u-int" name="user" required>{cand.internal.map((m) => <option key={m.user_id} value={m.user_id}>{m.display_name ?? 'Sin nombre'}</option>)}</select>
                  <label htmlFor="r-int">Rol en el proyecto</label>
                  <select id="r-int" name="role" required defaultValue={defaultRole(internalRoles, 'contributor')}>{internalRoles.map((r) => <option key={r.id} value={r.id}>{projectRoleLabel(r)}</option>)}</select>
                  <button>Agregar al proyecto</button>
                </form>)}
              {cand.external.length > 0 && (
                <form action={addProjectMember}>
                  <input type="hidden" name="project" value={id} />
                  <p className="hint">Personas externas de la organización (clientes):</p>
                  <label htmlFor="u-ext">Persona externa</label>
                  <select id="u-ext" name="user" required>{cand.external.map((m) => <option key={m.user_id} value={m.user_id}>{m.display_name ?? 'Sin nombre'}</option>)}</select>
                  <label htmlFor="r-ext">Rol en el proyecto</label>
                  <select id="r-ext" name="role" required defaultValue={defaultRole(externalRoles, 'client_stakeholder')}>{externalRoles.map((r) => <option key={r.id} value={r.id}>{projectRoleLabel(r)}</option>)}</select>
                  <button>Agregar al proyecto</button>
                </form>)}
            </div>
          </details>
          <details className="panel" open={!!sp.error && ['invalid_invite', 'mail_not_configured', 'mail_failed', 'already_member'].includes(sp.error)}>
            <summary>Invitar a un cliente a este proyecto</summary>
            <div className="panel-body">
              {!mailReady && <p className="hint" role="status">Las invitaciones se activan cuando se configure el correo (SMTP). Ver «Correo de invitaciones» en docs/despliegue-vercel.md.</p>}
              <form action={inviteExternal}>
                <input type="hidden" name="project" value={id} /><input type="hidden" name="org" value={project.organization_id} />
                <input type="hidden" name="guestRole" value={GUEST_ROLE_ID} />
                <label htmlFor="x-email">Correo</label><input id="x-email" name="email" type="email" required maxLength={254} disabled={!mailReady} />
                <label htmlFor="x-role">Rol en el proyecto</label>
                <select id="x-role" name="projectRole" required disabled={!mailReady} defaultValue={defaultRole(externalRoles, 'client_stakeholder')}>{externalRoles.map((r) => <option key={r.id} value={r.id}>{projectRoleLabel(r)}</option>)}</select>
                <p className="hint">Entra como «Invitado externo» de la organización y solo verá este proyecto.</p>
                <button disabled={!mailReady}>Enviar invitación</button>
              </form>
            </div>
          </details>
        </>
      )}
    </main>
  );
}
