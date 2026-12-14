#!/usr/bin/env bash
# Prueba de mutación de la seguridad: introduce defectos deliberados en una copia de las
# migraciones y exige que la batería de pruebas FALLE en cada uno. Si algún defecto
# "sobrevive" (la batería sigue en verde), faltan pruebas.
# Uso: db/tests/mutation_check.sh
set -uo pipefail
cd "$(dirname "$0")"
WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT
export POS_TEST_DB="${POS_TEST_DB:-pos_mut}"
survivors=0; total=0

mutate() {   # mutate "<descripción>" <archivo> "<texto original>" "<texto nuevo>"
  local desc="$1" file="$2" old="$3" new="$4"
  rm -rf "$WORK/m"; mkdir "$WORK/m"; cp ../migrations/*.sql "$WORK/m/"
  python3 - "$WORK/m/$file" "$old" "$new" <<'PY' || { echo "NO APLICABLE: $desc"; survivors=$((survivors+1)); return; }
import sys
p, old, new = sys.argv[1:4]
s = open(p).read()
if s.count(old) != 1:
    sys.exit(f"el texto aparece {s.count(old)} veces")
open(p, "w").write(s.replace(old, new))
PY
  total=$((total+1))
  if POS_MIGRATIONS_DIR="$WORK/m" ./run.sh >/dev/null 2>&1; then
    echo "SOBREVIVIÓ  $desc"; survivors=$((survivors+1))
  else
    echo "detectado   $desc"
  fi
}

mutate "projects_read sin control de acceso" 0900_rls_and_grants.sql \
  "using (private.can_read_project(id)
         and (deleted_at is null" "using (true
         and (deleted_at is null"
mutate "members_read abierto a todos" 0900_rls_and_grants.sql \
  "using (user_id = auth.uid() or private.has_org_permission(organization_id, 'org.members.read'));" "using (true);"
mutate "organizations_update sin permiso" 0900_rls_and_grants.sql \
  "using (private.has_org_permission(id, 'org.settings.manage'))
  with check" "using (private.is_active_member(id))
  with check"
mutate "audit_read abierto a miembros" 0900_rls_and_grants.sql \
  "using (organization_id is not null and private.has_org_permission(organization_id, 'audit.read'));" "using (private.is_active_member(organization_id));"
mutate "no se revocan privilegios a anon" 0900_rls_and_grants.sql \
  "execute format('revoke all on table public.%I from public, anon, authenticated', t);" "null;"
mutate "RLS no forzado" 0900_rls_and_grants.sql \
  "execute format('alter table public.%I force row level security', t);" "null;"
mutate "token_hash legible" 0900_rls_and_grants.sql \
  "grant select (id, organization_id, email, role_id, membership_type, project_id, project_role_id,
              expires_at, accepted_at, accepted_by, revoked_at, invited_by, created_at)" "grant select"
mutate "status de proyectos escribible" 0900_rls_and_grants.sql \
  "grant update (name, description, responsible_id, complexity_profile, priority, sort_order," "grant update (status, name, description, responsible_id, complexity_profile, priority, sort_order,"
mutate "MFA no se exige" 0700_security_helpers.sql \
  "as \$\$ select private.is_active_member(p_org) and private.mfa_satisfied(p_org) \$\$;" "as \$\$ select private.is_active_member(p_org) \$\$;"
mutate "externos ven proyectos de visibilidad organización" 1200_schedule_core.sql \
  "and m.status = 'active' and m.membership_type = 'internal'))" "and m.status = 'active'))"
mutate "has_org_permission ignora la organización" 0700_security_helpers.sql \
  "where m.organization_id = p_org and m.user_id = auth.uid()
      and m.status = 'active' and rp.permission_code = p_code)" "where m.user_id = auth.uid()
      and m.status = 'active' and rp.permission_code = p_code)"
mutate "accept_invitation no valida el correo" 0800_functions_api.sql \
  "or v_inv.expires_at <= now() or lower(v_user.email) is distinct from v_inv.email then" "or v_inv.expires_at <= now() then"
mutate "accept_invitation no valida caducidad" 0800_functions_api.sql \
  "or v_inv.expires_at <= now() or lower(v_user.email)" "or lower(v_user.email)"
mutate "admin puede otorgar owner al invitar" 0800_functions_api.sql \
  "if private.role_is_owner(p_role) and not private.is_org_owner(p_org) then
    raise exception 'only_owner_can_change_owner' using errcode = '42501';
  end if;

  if p_project" "if p_project"
mutate "change_project_status sin permiso" 0800_functions_api.sql \
  "if not private.has_project_permission(p_project, v_rule.required_permission) then" "if false then"
mutate "reopen_project sin motivo" 0800_functions_api.sql \
  "if nullif(btrim(coalesce(p_reason, '')), '') is null then" "if false then"
mutate "create_organization sin correo verificado" 0800_functions_api.sql \
  "if not exists (select 1 from auth.users u where u.id = v_uid and u.email_confirmed_at is not null) then" "if false then"
mutate "transición extra draft→approved" 0400_portfolios_programs_projects.sql \
  "  ('proposed',  'approved',  'project.approve',       false)," "  ('draft', 'approved', 'project.change_status', false),
  ('proposed',  'approved',  'project.approve',       false),"
mutate "aprobar sin project.approve" 0400_portfolios_programs_projects.sql \
  "  ('proposed',  'approved',  'project.approve',       false)," "  ('proposed',  'approved',  'project.change_status', false),"
mutate "sin protección del último owner" 0300_organizations_and_rbac.sql \
  "create trigger organization_members_last_owner before update or delete on public.organization_members
  for each row execute function private.protect_last_owner();" "-- sin protección"
mutate "auditoría actualizable" 0600_audit.sql \
  "create trigger audit_log_no_update_delete before update or delete on public.audit_log
  for each row execute function private.audit_immutable();" "-- sin bloqueo"
mutate "auditoría guarda token_hash" 0600_audit.sql \
  "as \$\$ select p_values - 'token_hash' \$\$;" "as \$\$ select p_values \$\$;"
mutate "login: un acierto levanta el bloqueo" 1000_login_attempts.sql \
  "  if v_lock is not null then
    return v_lock;
  end if;" "  if v_lock is not null and not p_succeeded then
    return v_lock;
  end if;"
mutate "panel sin security_invoker" 1100_dashboard.sql \
  "with (security_invoker = true) as" "as"

# ---- R2: cronograma ----
mutate "apply_schedule ignora la versión (sin bloqueo optimista)" 1400_schedule_api.sql \
  "if v_sched.schedule_version <> p_expected_version then" "if false then"
mutate "apply_schedule sin comprobar permiso del actor" 1400_schedule_api.sql \
  "if p_actor is null or not private.user_can_project(p_actor, p_project, 'schedule.edit') then" "if false then"
mutate "apply_schedule ejecutable por usuarios" 1400_schedule_api.sql \
  "grant execute on function public.apply_schedule(uuid, integer, uuid, jsonb, jsonb) to service_role;" "grant execute on function public.apply_schedule(uuid, integer, uuid, jsonb, jsonb) to authenticated, service_role;"
mutate "avance sin comprobar permiso" 1400_schedule_api.sql \
  "if not coalesce(private.has_project_permission(v_act.project_id, 'schedule.edit')" "if false and coalesce(private.has_project_permission(v_act.project_id, 'schedule.edit')"
mutate "línea base sin exigir cronograma al día" 1400_schedule_api.sql \
  "if v_sched.computed_version is distinct from v_sched.schedule_version then" "if false then"
mutate "sin guardia de ciclos" 1200_schedule_core.sql \
  "create trigger dependencies_cycle_guard before insert on public.activity_dependencies
  for each row execute function private.dependencies_cycle_guard();" "-- sin guardia"
mutate "la duración no sube la versión" 1200_schedule_core.sql \
  "create trigger activities_bump_duration after update of duration on public.activities
  for each row when (old.duration is distinct from new.duration)
  execute function private.bump_schedule_trigger();" "-- sin bump"
mutate "actividades editables en proyecto cerrado" 1200_schedule_core.sql \
  "  perform private.assert_project_writable(v_project);
  if tg_op = 'DELETE' then
    return old;
  end if;" "  if tg_op = 'DELETE' then
    return old;
  end if;"
mutate "papelera visible para miembros (datos hijos)" 1200_schedule_core.sql \
  "      and (p.deleted_at is null or private.has_project_permission(p.id, 'project.delete'))
" ""
mutate "línea base modificable" 1300_baselines.sql \
  "create trigger baselines_immutable before update or delete on public.baselines
  for each row execute function private.baseline_immutable();" "-- sin bloqueo"
mutate "actividades: inserción sin permiso" 1500_schedule_rls.sql \
  "create policy activities_insert on public.activities for insert to authenticated
  with check (private.has_project_permission(project_id, 'schedule.edit'));" "create policy activities_insert on public.activities for insert to authenticated
  with check (true);"
mutate "fechas calculadas escribibles por usuarios" 1500_schedule_rls.sql \
  "grant update (phase_id, name, description, duration, assignee_id, sort_order) on public.activities to authenticated;" "grant update (early_start, phase_id, name, description, duration, assignee_id, sort_order) on public.activities to authenticated;"
mutate "dependencias legibles por cualquier usuario" 1500_schedule_rls.sql \
  "create policy dependencies_read on public.activity_dependencies for select to authenticated
  using (private.can_read_project(project_id));" "create policy dependencies_read on public.activity_dependencies for select to authenticated
  using (true);"
mutate "líneas base legibles por cualquier usuario" 1500_schedule_rls.sql \
  "create policy baselines_read on public.baselines for select to authenticated
  using (private.can_read_project(project_id));" "create policy baselines_read on public.baselines for select to authenticated
  using (true);"

mutate "avance: sin coalesce externo (NULL salta el rechazo)" 1400_schedule_api.sql \
  "if not coalesce(private.has_project_permission(v_act.project_id, 'schedule.edit')
          or (coalesce(v_act.assignee_id = v_uid, false)" "if not (private.has_project_permission(v_act.project_id, 'schedule.edit')
          or (v_act.assignee_id = v_uid"
mutate "guardia de ciclos con privilegios elevados (filtra el grafo)" 1200_schedule_core.sql \
  "create function private.dependencies_cycle_guard() returns trigger
language plpgsql set search_path = ''" "create function private.dependencies_cycle_guard() returns trigger
language plpgsql security definer set search_path = ''"

mutate "import: función con privilegios elevados (salta RLS)" 1700_import_activities.sql \
  "language plpgsql security invoker set search_path = ''" "language plpgsql security definer set search_path = ''"
mutate "import: sin comprobar permiso de edición" 1700_import_activities.sql \
  "if not public.can_edit_schedule(p_project) then" "if false then"
mutate "import: sin límite de filas" 1700_import_activities.sql \
  "jsonb_array_length(p_rows) > 1000" "jsonb_array_length(p_rows) > 100000"
mutate "import: permite autodependencia" 1700_import_activities.sql \
  "if v_pref = v_ref then" "if false then"
mutate "import: acepta ref repetido" 1700_import_activities.sql \
  "if v_ids ? v_ref then" "if false then"
mutate "import: acepta duración decimal" 1700_import_activities.sql \
  "(v_row ->> 'duration') !~ '^[0-9]{1,5}\$'" "false"

mutate "wbs: sin comprobar scope.edit" 1800_wbs_deliverables.sql \
  "if not private.can_read_project(p_project) or not private.has_project_permission(p_project, 'scope.edit') then" "if not private.can_read_project(p_project) then"
mutate "wbs: permite mover bajo un descendiente" 1800_wbs_deliverables.sql \
  "if p_parent = p_node or exists (" "if false and exists ("
mutate "wbs: permite borrar nodos con hijos" 1800_wbs_deliverables.sql \
  "if exists (select 1 from public.wbs_nodes where parent_id = p_node) then" "if false then"
mutate "wbs: sin límite de profundidad" 1800_wbs_deliverables.sql \
  "if v_depth > 10 then" "if v_depth > 1000 then"
mutate "wbs: FK de padre en cascada (borra subárboles)" 1800_wbs_deliverables.sql \
  "on delete restrict" "on delete cascade"
mutate "wbs: el código se puede editar a mano" 1800_wbs_deliverables.sql \
  "grant update (name, description) on public.wbs_nodes" "grant update (name, description, code) on public.wbs_nodes"
mutate "wbs: se edita en proyecto cerrado" 1800_wbs_deliverables.sql \
  "create function private.wbs_direct_guard() returns trigger
language plpgsql security definer set search_path = ''
as \$\$
begin
  perform private.assert_project_writable(coalesce(new.project_id, old.project_id));" "create function private.wbs_direct_guard() returns trigger
language plpgsql security definer set search_path = ''
as \$\$
begin
  null;"
mutate "entregables: cualquiera con scope.edit cambia la revisión" 1800_wbs_deliverables.sql \
  "      if new.review_status <> old.review_status
         and not private.has_project_permission(new.project_id, 'scope.review') then" "      if false then"
mutate "entregables: se crea ya aceptado sin scope.review" 1800_wbs_deliverables.sql \
  "if tg_op = 'INSERT' and tg_table_name = 'deliverables' and new.review_status <> 'pending'" "if false and new.review_status <> 'pending'"
mutate "wbs: recodificación sin reordenar hermanos" 1800_wbs_deliverables.sql \
  "update public.wbs_nodes set position = position * 2 where project_id = p_project and parent_id is not distinct from p_parent;" "null;"

mutate "requisitos: se aprueban sin entregable" 1900_requirements_traceability.sql \
  "r.id = v_id and r.status in ('approved', 'implemented', 'verified')" "r.id = v_id and r.status in ('approved')"
mutate "requisitos: quitar el último vínculo no se comprueba" 1900_requirements_traceability.sql \
  "create constraint trigger requirement_links_coverage after delete on public.requirement_deliverables
  deferrable initially immediate for each row execute function private.requirement_coverage_check();" "select 1;"
mutate "requisitos: el código se repite (sin cerrojo ni máximo)" 1900_requirements_traceability.sql \
  "select coalesce(max(seq), 0) + 1 into new.seq from public.requirements where project_id = new.project_id;" "new.seq := 1;"
mutate "requisitos: seq editable" 1900_requirements_traceability.sql \
  "       or new.seq <> old.seq then" "       or false then"
mutate "requisitos: lectura abierta a cualquiera" 1900_requirements_traceability.sql \
  "create policy requirements_read on public.requirements for select to authenticated
  using (private.can_read_project(project_id));" "create policy requirements_read on public.requirements for select to authenticated
  using (true);"
mutate "requisitos: se escriben sin scope.edit" 1900_requirements_traceability.sql \
  "create policy requirements_insert on public.requirements for insert to authenticated
  with check (private.has_project_permission(project_id, 'scope.edit'));" "create policy requirements_insert on public.requirements for insert to authenticated
  with check (true);"
mutate "trazabilidad: la vista salta RLS" 1900_requirements_traceability.sql \
  "create view public.requirement_traceability
with (security_invoker = true) as" "create view public.requirement_traceability
with (security_invoker = false) as"
mutate "trazabilidad: cuenta entregables no aceptados como aceptados" 1900_requirements_traceability.sql \
  "where l.requirement_id = r.id and d.review_status = 'accepted')" "where l.requirement_id = r.id)"
mutate "requisitos: se editan en proyecto cerrado" 1900_requirements_traceability.sql \
  "create function private.requirement_before() returns trigger
language plpgsql security definer set search_path = ''
as \$\$
begin
  perform private.assert_project_writable(coalesce(new.project_id, old.project_id));" "create function private.requirement_before() returns trigger
language plpgsql security definer set search_path = ''
as \$\$
begin
  null;"

mutate "charter: sin compuerta draft → proposed" 2000_project_charter.sql \
  "if old.status = 'draft' and new.status = 'proposed' then" "if false then"
mutate "charter: objetivos de cualquier longitud" 2000_project_charter.sql \
  "coalesce(char_length(btrim(c.objectives)), 0) < 10" "coalesce(char_length(btrim(c.objectives)), 0) < 0"
mutate "charter: alcance de cualquier longitud" 2000_project_charter.sql \
  "coalesce(char_length(btrim(c.scope)), 0) < 10" "coalesce(char_length(btrim(c.scope)), 0) < 0"
mutate "charter: no exige stakeholders" 2000_project_charter.sql \
  "case when not exists (select 1 from public.project_stakeholders s" "case when false and not exists (select 1 from public.project_stakeholders s"
mutate "charter: editable tras aprobar" 2000_project_charter.sql \
  "v_status not in ('draft', 'proposed')" "v_status not in ('draft', 'proposed', 'approved')"
mutate "charter: stakeholder interno de otra organización" 2000_project_charter.sql \
  "if tg_op <> 'DELETE' and new.user_id is not null and not exists (" "if false and not exists ("
mutate "charter: lectura abierta" 2000_project_charter.sql \
  "create policy charters_read on public.project_charters for select to authenticated
  using (private.can_read_project(project_id));" "create policy charters_read on public.project_charters for select to authenticated
  using (true);"
mutate "charter: se escribe sin project.update" 2000_project_charter.sql \
  "create policy charters_insert on public.project_charters for insert to authenticated
  with check (private.has_project_permission(project_id, 'project.update'));" "create policy charters_insert on public.project_charters for insert to authenticated
  with check (true);"
mutate "stakeholders: se editan en proyecto cerrado" 2000_project_charter.sql \
  "create function private.stakeholder_guard() returns trigger
language plpgsql security definer set search_path = ''
as \$\$
begin
  perform private.assert_project_writable(coalesce(new.project_id, old.project_id));" "create function private.stakeholder_guard() returns trigger
language plpgsql security definer set search_path = ''
as \$\$
begin
  null;"
mutate "charter_status revela proyectos ajenos" 2000_project_charter.sql \
  "  if not private.can_read_project(p_project) then
    raise exception 'project_not_found' using errcode = 'P0002';
  end if;
  v_missing :=" "  v_missing :="
mutate "stakeholders: escritura abierta" 2000_project_charter.sql \
  "create policy stakeholders_insert on public.project_stakeholders for insert to authenticated
  with check (private.has_project_permission(project_id, 'project.update'));" "create policy stakeholders_insert on public.project_stakeholders for insert to authenticated
  with check (true);"

mutate "salud: verde exige atraso estrictamente menor" 2100_project_health.sql \
  "when v_variance <= v_amber then 'green'" "when v_variance < v_amber then 'green'"
mutate "salud: el límite rojo es exclusivo" 2100_project_health.sql \
  "when v_variance <= v_red then 'amber'" "when v_variance < v_red then 'amber'"
mutate "salud: usa la PRIMERA línea base" 2100_project_health.sql \
  "order by b.version desc limit 1;" "order by b.version asc limit 1;"
mutate "salud: ignora feriados" 2100_project_health.sql \
  "         and not exists (select 1 from public.project_calendar_days c where c.project_id = p_project and c.day = g.day::date and c.kind = 'holiday'));" "         );"
mutate "salud: ignora días laborables extra" 2100_project_health.sql \
  "where exists (select 1 from public.project_calendar_days c where c.project_id = p_project and c.day = g.day::date and c.kind = 'working')
     or (" "where ("
mutate "salud: pierde el signo del atraso" 2100_project_health.sql \
  "return case when p_to >= p_from then v_n else -v_n end;" "return v_n;"
mutate "salud: no se recalcula al cambiar umbrales" 2100_project_health.sql \
  "create trigger organizations_health after update of health_amber_days, health_red_days on public.organizations
  for each row execute function private.health_after_thresholds();" "select 1;"
mutate "salud: no se recalcula al crear la línea base" 2100_project_health.sql \
  "create trigger baselines_health after insert on public.baselines
  for each row execute function private.health_after_baseline();" "select 1;"
mutate "salud: no se recalcula al calcular fechas" 2100_project_health.sql \
  "create trigger project_schedules_health after insert or update of computed_finish on public.project_schedules
  for each row execute function private.health_after_schedule();" "select 1;"
mutate "salud: umbrales incoherentes permitidos" 2100_project_health.sql \
  "add constraint organizations_health_thresholds check (health_red_days >= health_amber_days);" "add constraint organizations_health_thresholds check (true);"
mutate "salud: sin línea base se calcula igual" 2100_project_health.sql \
  "if v_finish is not null and v_base_finish is not null then" "if v_finish is not null then"

mutate "requisitos: crear con estado distinto de propuesto sin scope.review" 2200_requirements_review.sql \
  "v_gated := new.status <> 'proposed';" "v_gated := false;"
mutate "requisitos: cambiar estado no exige scope.review" 2200_requirements_review.sql \
  "v_gated := new.status <> old.status" "v_gated := false and new.status <> old.status"
mutate "requisitos: desde propuesto se salta a implementado" 2200_requirements_review.sql \
  "old.status in ('approved', 'implemented', 'verified') and new.status" "old.status in ('proposed', 'rejected', 'approved', 'implemented', 'verified') and new.status"
mutate "requisitos: avanzar uno aprobado también exige scope.review" 2200_requirements_review.sql \
  "and not (old.status in ('approved', 'implemented', 'verified') and new.status in ('approved', 'implemented', 'verified'));" ";"
mutate "requisitos: el permiso no se comprueba" 2200_requirements_review.sql \
  "if v_gated and not private.has_project_permission(new.project_id, 'scope.review') then" "if false then"
mutate "recursos: project_manager sin resource.manage" 2300_resources.sql \
  "r.key in ('owner', 'admin', 'project_manager')" "r.key in ('owner', 'admin')"
mutate "recursos: un externo ve los recursos" 2300_resources.sql \
  "using (private.is_internal_member(organization_id));" "using (private.can_access_org(organization_id));"
mutate "recursos: se puede vincular a un externo" 2300_resources.sql \
  "      perform private.assert_internal_active_member(new.organization_id, new.user_id, 'resource_user');" "      null;"
mutate "recursos: un equipo con miembro" 2300_resources.sql \
  "if new.kind <> 'person' then" "if false then"
mutate "recursos: asignar un recurso inactivo" 2300_resources.sql \
  "where r.id = new.resource_id and r.active)" "where r.id = new.resource_id)"
mutate "recursos: borrar un recurso borra sus asignaciones" 2300_resources.sql \
  "references public.resources (id, organization_id) on delete restrict" "references public.resources (id, organization_id) on delete cascade"
mutate "recursos: dedicación 0 permitida" 2300_resources.sql \
  "check (allocation_percent between 1 and 100)" "check (allocation_percent between 0 and 100)"
mutate "recursos: crear recursos sin resource.manage" 2300_resources.sql \
  "create policy resources_insert on public.resources for insert to authenticated
  with check (private.has_org_permission(organization_id, 'resource.manage'));" "create policy resources_insert on public.resources for insert to authenticated
  with check (private.can_access_org(organization_id));"
mutate "recursos: asignar sin schedule.edit" 2300_resources.sql \
  "create policy activity_resources_insert on public.activity_resources for insert to authenticated
  with check (private.has_project_permission(project_id, 'schedule.edit'));" "create policy activity_resources_insert on public.activity_resources for insert to authenticated
  with check (private.can_read_project(project_id));"
mutate "recursos: la carga la consulta cualquiera" 2500_resource_absences.sql \
  "if not private.is_internal_member(p_org) then" "if false then"
mutate "recursos: la carga ignora feriados" 2500_resource_absences.sql \
  "               and not exists (select 1 from public.project_calendar_days c where c.project_id = ar.project_id and c.day = g.day::date and c.kind = 'holiday')))" "               ))"
mutate "recursos: la carga ignora días laborables extra" 2500_resource_absences.sql \
  "(exists (select 1 from public.project_calendar_days c where c.project_id = ar.project_id and c.day = g.day::date and c.kind = 'working')
           or" "(false
           or"
mutate "recursos: la carga cuenta proyectos en la papelera" 2500_resource_absences.sql \
  "p.deleted_at is null and p.status <> 'cancelled'" "p.status <> 'cancelled'"
mutate "recursos: la carga cuenta proyectos cancelados" 2500_resource_absences.sql \
  "p.deleted_at is null and p.status <> 'cancelled'" "p.deleted_at is null"
mutate "recursos: la carga no recorta por el rango" 2500_resource_absences.sql \
  "generate_series(greatest(a.early_start, p_from), least(a.early_finish, p_to)" "generate_series(a.early_start, a.early_finish"
mutate "recursos: la capacidad semanal es de 4 días" 2500_resource_absences.sql \
  "(5 - coalesce(ab.n, 0)), 2),
         (round(w.h, 2) > round(w.daily_hours * (5 - coalesce(ab.n, 0)), 2))" "(4 - coalesce(ab.n, 0)), 2),
         (round(w.h, 2) > round(w.daily_hours * (4 - coalesce(ab.n, 0)), 2))"
mutate "recursos: sobreasignado con exactamente la capacidad" 2500_resource_absences.sql \
  "(round(w.h, 2) > round(w.daily_hours * (5 - coalesce(ab.n, 0)), 2))" "(round(w.h, 2) >= round(w.daily_hours * (5 - coalesce(ab.n, 0)), 2))"
mutate "recursos: la carga ignora el porcentaje de dedicación" 2500_resource_absences.sql \
  "sum(d.allocation_percent / 100.0 * d.daily_hours)" "sum(d.daily_hours)"
mutate "recursos: rango máximo de 373 días" 2500_resource_absences.sql \
  "if p_to - p_from > 372 then" "if p_to - p_from > 373 then"
mutate "recursos: la carga no suma otros proyectos" 2500_resource_absences.sql \
  "where ar.organization_id = p_org
      and p.deleted_at" "where ar.organization_id = p_org and private.can_read_project(ar.project_id)
      and p.deleted_at"
mutate "ausencias: la capacidad ignora las ausencias" 2500_resource_absences.sql \
  "left join absent ab on ab.rid = w.rid and ab.wk = w.wk" "left join absent ab on false"
mutate "ausencias: una ausencia cuenta los fines de semana" 2500_resource_absences.sql \
  "least(ab.end_date, wk0.wk + 4)" "least(ab.end_date, wk0.wk + 6)"
mutate "ausencias: las ausencias solapadas se suman dos veces" 2500_resource_absences.sql \
  "select distinct ab.resource_id as rid, g.day::date as day" "select ab.resource_id as rid, g.day::date as day"
mutate "ausencias: no se recorta al inicio de la semana" 2500_resource_absences.sql \
  "greatest(ab.start_date, wk0.wk)" "ab.start_date"
mutate "ausencias: registrar sin resource.manage" 2500_resource_absences.sql \
  "create policy resource_absences_insert on public.resource_absences for insert to authenticated
  with check (private.has_org_permission(organization_id, 'resource.manage'));" "create policy resource_absences_insert on public.resource_absences for insert to authenticated
  with check (private.is_internal_member(organization_id));"
mutate "ausencias: un externo ve las ausencias" 2500_resource_absences.sql \
  "using (private.is_internal_member(organization_id));" "using (private.can_access_org(organization_id));"
mutate "ausencias: sin límite de 365 días" 2500_resource_absences.sql \
  "check (end_date - start_date <= 365)," "check (end_date - start_date <= 4000),"
mutate "ausencias: el fin puede ser anterior al inicio" 2500_resource_absences.sql \
  "check (end_date >= start_date)," "check (true),"
mutate "recursos: can_manage_resources siempre verdadero" 2400_can_manage_resources.sql \
  "select coalesce(private.has_org_permission(p_org, 'resource.manage'), false)" "select true"
mutate "recursos: can_manage_resources con otro permiso" 2400_can_manage_resources.sql \
  "private.has_org_permission(p_org, 'resource.manage')" "private.has_org_permission(p_org, 'project.create')"
mutate "asignar: un viewer puede asignar" 2700_members_assign_resources.sql \
  "and r.key in ('project_manager', 'team_lead', 'contributor')" "and r.key in ('project_manager', 'team_lead', 'contributor', 'viewer')"
mutate "asignar: un cliente/stakeholder puede asignar" 2700_members_assign_resources.sql \
  "and r.key in ('project_manager', 'team_lead', 'contributor')" "and r.key <> 'viewer'"
mutate "asignar: no exige rol del proyecto" 2700_members_assign_resources.sql \
  "join public.roles r on r.id = pm.role_id and r.is_system and r.scope = 'project'
         and r.key in ('project_manager', 'team_lead', 'contributor')" "left join public.roles r on r.id = pm.role_id"
mutate "asignar: un miembro suspendido puede asignar" 2700_members_assign_resources.sql \
  "and m.status = 'active' and m.membership_type = 'internal'" "and m.membership_type = 'internal'"
mutate "asignar: un externo puede asignar" 2700_members_assign_resources.sql \
  "and m.status = 'active' and m.membership_type = 'internal'" "and m.status = 'active'"
mutate "asignar: se pierde el permiso schedule.edit" 2700_members_assign_resources.sql \
  "select coalesce(private.has_project_permission(p_project, 'schedule.edit'), false)" "select false"
mutate "asignar: borrar sin control" 2600_assignee_assigns_resources.sql \
  "create policy activity_resources_delete on public.activity_resources for delete to authenticated
  using (private.can_assign_resources(project_id, activity_id));" "create policy activity_resources_delete on public.activity_resources for delete to authenticated
  using (true);"
mutate "asignar: cambiar asignaciones sin control" 2600_assignee_assigns_resources.sql \
  "using (private.can_assign_resources(project_id, activity_id))
  with check (private.can_assign_resources(project_id, activity_id));
create policy activity_resources_delete" "using (true)
  with check (private.can_assign_resources(project_id, activity_id));
create policy activity_resources_delete"
mutate "asignar: la interfaz ofrece asignar a quien no puede leer el proyecto" 2700_members_assign_resources.sql \
  "select coalesce(private.can_read_project(p_project) and private.can_assign_resources(p_project, null), false)" "select coalesce(private.can_assign_resources(p_project, null), false)"
mutate "asignar: la interfaz siempre ofrece asignar" 2700_members_assign_resources.sql \
  "select coalesce(private.can_read_project(p_project) and private.can_assign_resources(p_project, null), false)" "select true"
mutate "raci: sin comprobar scope.edit" 2800_raci.sql \
  "perform private.wbs_authorize(v_project);" "perform private.require_auth();"
mutate "raci: acepta a quien no es miembro del proyecto" 2800_raci.sql \
  "if not exists (select 1 from public.project_members where project_id = v_project and user_id = p_user) then" "if false then"
mutate "raci: permite dos aprobadores" 2800_raci.sql \
  "if 'A' = any (v_roles) and exists (" "if false and exists ("
mutate "raci: el aprobador se bloquea a sí mismo" 2800_raci.sql \
  "role = 'A' and user_id <> p_user) then" "role = 'A') then"
mutate "raci: sin índice de un solo aprobador" 2800_raci.sql \
  "create unique index raci_one_accountable_uq on public.raci_assignments (deliverable_id) where role = 'A';" "create index raci_one_accountable_uq on public.raci_assignments (deliverable_id) where role = 'A';"
mutate "raci: acepta combinaciones inválidas (C con I)" 2800_raci.sql \
  "if v_roles not in ('{}', '{R}', '{A}', '{A,R}', '{C}', '{I}') then" "if false then"
mutate "raci: no reemplaza, suma" 2800_raci.sql \
  "delete from public.raci_assignments where deliverable_id = p_deliverable and user_id = p_user and role <> all (v_roles);" ""
mutate "raci: quitar no borra" 2800_raci.sql \
  "and role <> all (v_roles);" "and role <> all (v_roles) and false;"
mutate "raci: la persona no se cae al salir del proyecto" 2800_raci.sql \
  "foreign key (project_id, user_id) references public.project_members (project_id, user_id) on delete cascade" "foreign key (project_id, user_id) references public.project_members (project_id, user_id) on delete no action"
mutate "raci: lectura abierta a todos" 2800_raci.sql \
  "using (private.can_read_project(project_id));" "using (true);"
mutate "raci: escritura directa permitida" 2800_raci.sql \
  "grant select on public.raci_assignments to authenticated;" "grant select, insert, delete on public.raci_assignments to authenticated;"
mutate "raci: sin auditoría" 2800_raci.sql \
  "create trigger raci_assignments_audit after insert or delete on public.raci_assignments
  for each row execute function private.audit_trigger();" ""
mutate "raci: la interfaz siempre ofrece editar" 2800_raci.sql \
  "select coalesce(private.can_read_project(p_project) and private.has_project_permission(p_project, 'scope.edit'), false)" "select true"
mutate "raci: la interfaz ofrece editar a quien solo lee" 2800_raci.sql \
  "select coalesce(private.can_read_project(p_project) and private.has_project_permission(p_project, 'scope.edit'), false)" "select coalesce(private.can_read_project(p_project), false)"
mutate "notas: las lee cualquiera con acceso (incluye externos)" 2900_activity_notes.sql \
  "and m.status = 'active' and m.membership_type = 'internal'
    where p.id = p_project and p.deleted_at is null)
\$\$;
revoke all on function private.can_read_notes" "and m.status = 'active'
    where p.id = p_project and p.deleted_at is null)
\$\$;
revoke all on function private.can_read_notes"
mutate "notas: un visor escribe" 2900_activity_notes.sql \
  "r.key in ('project_manager', 'team_lead', 'contributor')
      where pm.project_id = p_project and pm.user_id = auth.uid()))" "r.key in ('project_manager', 'team_lead', 'contributor', 'viewer')
      where pm.project_id = p_project and pm.user_id = auth.uid()))"
mutate "notas: escribir sin ser miembro con rol" 2900_activity_notes.sql \
  "select private.can_read_notes(p_project) and (" "select private.can_read_notes(p_project) and (true or"
mutate "notas: se escribe en proyecto cerrado" 2900_activity_notes.sql \
  "with check (private.can_write_notes(project_id) and author_id = auth.uid() and private.project_is_writable(project_id));" "with check (private.can_write_notes(project_id) and author_id = auth.uid());"
mutate "notas: cualquiera edita la de otro" 2900_activity_notes.sql \
  "using (author_id = auth.uid() and private.can_write_notes(project_id) and private.project_is_writable(project_id))
  with check" "using (private.can_write_notes(project_id) and private.project_is_writable(project_id))
  with check"
mutate "notas: se edita aunque el proyecto esté cerrado" 2900_activity_notes.sql \
  "using (author_id = auth.uid() and private.can_write_notes(project_id) and private.project_is_writable(project_id))" "using (author_id = auth.uid() and private.can_write_notes(project_id))"
mutate "notas: se puede cambiar más que el texto" 2900_activity_notes.sql \
  "grant update (body) on public.activity_notes to authenticated;" "grant update (body, activity_id) on public.activity_notes to authenticated;"
mutate "notas: el colaborador borra las de otros" 2900_activity_notes.sql \
  "and ((author_id = auth.uid() and private.can_write_notes(project_id))
              or coalesce(private.has_project_permission(project_id, 'schedule.edit'), false)));" "and true);"
mutate "notas: el PM no puede borrar las de otros" 2900_activity_notes.sql \
  "
              or coalesce(private.has_project_permission(project_id, 'schedule.edit'), false)));" "));"
mutate "notas: se borra en proyecto cerrado" 2900_activity_notes.sql \
  "using (private.project_is_writable(project_id) and private.can_read_notes(project_id)" "using (private.can_read_notes(project_id)"
mutate "notas: quien salió del proyecto borra las suyas" 2900_activity_notes.sql \
  "((author_id = auth.uid() and private.can_write_notes(project_id))" "((author_id = auth.uid())"
mutate "notas: lectura abierta a todos" 2900_activity_notes.sql \
  "using (private.can_read_notes(project_id));" "using (true);"
mutate "notas: acepta cuerpo en blanco" 2900_activity_notes.sql \
  "check (body ~ '\\S' and char_length(body) <= 2000)" "check (char_length(body) <= 2000)"
mutate "notas: sin tope de longitud" 2900_activity_notes.sql \
  "and char_length(body) <= 2000)" ")"
mutate "notas: no cambia la fecha de edición" 2900_activity_notes.sql \
  "create trigger activity_notes_touch before update on public.activity_notes
  for each row execute function private.touch_updated_at();" ""
mutate "notas: sin auditoría" 2900_activity_notes.sql \
  "create trigger activity_notes_audit after insert or update or delete on public.activity_notes
  for each row execute function private.audit_trigger();" ""
mutate "notas: la interfaz siempre ofrece escribir" 2900_activity_notes.sql \
  "as \$\$ select coalesce(private.can_write_notes(p_project), false) \$\$;" "as \$\$ select true \$\$;"
mutate "fecha límite: admite tareas (sin la restricción de hito)" 3000_milestone_deadline.sql \
  "alter table public.activities add constraint activities_deadline_only_milestone
  check (deadline is null or duration = 0);" ""
mutate "fecha límite: no se puede actualizar (sin permiso de columna)" 3000_milestone_deadline.sql \
  "grant update (deadline) on public.activities to authenticated;" ""
mutate "fecha límite: no se puede crear con ella (sin permiso de columna)" 3000_milestone_deadline.sql \
  "grant insert (deadline) on public.activities to authenticated;" ""
echo "----"
# ---- Registro de riesgos (3100) ----
mutate "riesgos: los lee cualquiera con acceso (incluye externos)" 3100_project_risks.sql \
  "using (private.can_read_notes(project_id));
create policy project_risks_insert" "using (private.can_read_project(project_id));
create policy project_risks_insert"
mutate "riesgos: un visor registra" 3100_project_risks.sql \
  "for insert to authenticated
  with check (private.can_write_notes(project_id) and" "for insert to authenticated
  with check (private.can_read_notes(project_id) and"
mutate "riesgos: se registra en proyecto cerrado" 3100_project_risks.sql \
  "and author_id = auth.uid() and private.project_is_writable(project_id));" "and author_id = auth.uid());"
mutate "riesgos: cualquiera edita el de otro" 3100_project_risks.sql \
  "(author_id = auth.uid() or owner_id = auth.uid() or coalesce(private.has_project_permission(project_id, 'schedule.edit'), false))" "true"
mutate "riesgos: el responsable no puede editar" 3100_project_risks.sql \
  "author_id = auth.uid() or owner_id = auth.uid() or" "author_id = auth.uid() or"
mutate "riesgos: se edita aunque el proyecto esté cerrado" 3100_project_risks.sql \
  "using (private.project_is_writable(project_id) and private.can_write_notes(project_id)
         and (author_id" "using (private.can_write_notes(project_id)
         and (author_id"
mutate "riesgos: el colaborador borra los de otros" 3100_project_risks.sql \
  "((author_id = auth.uid() and private.can_write_notes(project_id))" "(true"
mutate "riesgos: se borra en proyecto cerrado" 3100_project_risks.sql \
  "using (private.project_is_writable(project_id) and private.can_read_notes(project_id)
         and ((author_id" "using (private.can_read_notes(project_id)
         and ((author_id"
mutate "riesgos: responsable que no es miembro" 3100_project_risks.sql \
  "if not exists (select 1 from public.project_members pm where pm.project_id = new.project_id and pm.user_id = new.owner_id) then" "if false then"
mutate "riesgos: numeración compartida entre proyectos" 3100_project_risks.sql \
  "from public.project_risks r where r.project_id = new.project_id;" "from public.project_risks r;"
mutate "riesgos: el número se puede cambiar al editar" 3100_project_risks.sql \
  "new.number := old.number;" "null;"
mutate "riesgos: se puede cambiar más de lo permitido" 3100_project_risks.sql \
  "grant update (title, description," "grant update (project_id, title, description,"
mutate "riesgos: probabilidad fuera de 1 a 5" 3100_project_risks.sql \
  "check (probability between 1 and 5)" "check (probability between 0 and 9)"
mutate "riesgos: impacto fuera de 1 a 5" 3100_project_risks.sql \
  "check (impact between 1 and 5)" "check (impact between 0 and 9)"
mutate "riesgos: título en blanco" 3100_project_risks.sql \
  "check (btrim(title) <> '' and char_length(title) <= 200)" "check (char_length(title) <= 200)"
mutate "riesgos: puntaje mal calculado" 3100_project_risks.sql \
  "generated always as (probability * impact) stored" "generated always as (probability + impact) stored"
mutate "riesgos: sin auditoría" 3100_project_risks.sql \
  "create trigger project_risks_audit after insert or update or delete on public.project_risks
  for each row execute function private.audit_trigger();" ""

mutate "esquema: sin control de permisos de cronograma" 3200_import_outline.sql \
  "if not public.can_edit_schedule(p_project) then" "if false then"
mutate "esquema: la función pasa a SECURITY DEFINER" 3200_import_outline.sql \
  "returns jsonb
language plpgsql security invoker" "returns jsonb
language plpgsql security definer"
mutate "esquema: ejecutable por anon" 3200_import_outline.sql \
  "grant execute on function public.import_outline(uuid, jsonb, jsonb) to authenticated;" "grant execute on function public.import_outline(uuid, jsonb, jsonb) to anon, authenticated;"
mutate "esquema: no reutiliza grupos existentes" 3200_import_outline.sql \
  "and lower(btrim(n.name)) = lower(v_name)" "and false"
mutate "esquema: reutilización distingue mayúsculas" 3200_import_outline.sql \
  "lower(btrim(n.name)) = lower(v_name)" "btrim(n.name) = v_name"
mutate "esquema: reutiliza grupos de cualquier padre" 3200_import_outline.sql \
  "n.parent_id is not distinct from v_parent" "true"
mutate "esquema: las actividades no cuelgan de su grupo" 3200_import_outline.sql \
  "update public.activities set wbs_node_id = (v_ids ->> v_key)::uuid" "update public.activities set wbs_node_id = null"
mutate "esquema: actividad asignada a la fila equivocada" 3200_import_outline.sql \
  "sort_order = v_base + v_i;" "sort_order = v_base + v_i + 1;"
mutate "esquema: acepta padre que no está antes" 3200_import_outline.sql \
  "if not (v_ids ? v_pkey) then" "if false then"
mutate "esquema: acepta códigos de grupo repetidos" 3200_import_outline.sql \
  "if v_ids ? v_key then" "if false then"
mutate "esquema: no limpia espacios del nombre" 3200_import_outline.sql \
  "regexp_replace(btrim(coalesce(v_g ->> 'name', '')), '\s+', ' ', 'g')" "btrim(coalesce(v_g ->> 'name', ''))"
mutate "esquema: sin tope de grupos" 3200_import_outline.sql \
  "if jsonb_array_length(p_groups) > 1000 then" "if jsonb_array_length(p_groups) > 100000 then"
mutate "esquema: acepta grupo inexistente en una actividad" 3200_import_outline.sql \
  "if not (v_ids ? v_key) then" "if false then"
mutate "esquema: acepta un archivo vacío" 3200_import_outline.sql \
  "if jsonb_array_length(p_groups) + jsonb_array_length(p_rows) = 0 then" "if false then"

mutate "equipo: cualquiera lista los miembros" 3300_list_org_members.sql \
  "if not private.has_org_permission(p_org, 'org.members.read') then" "if false then"
mutate "equipo: todos ven los correos" 3300_list_org_members.sql \
  "case when private.has_org_permission(p_org, 'org.members.invite') then u.email::text end" "u.email::text"
mutate "equipo: el listado mezcla organizaciones" 3300_list_org_members.sql \
  "where m.organization_id = p_org
     order by" "where true
     order by"
mutate "equipo: listado ejecutable por anon" 3300_list_org_members.sql \
  "grant execute on function public.list_org_members(uuid) to authenticated;" "grant execute on function public.list_org_members(uuid) to anon, authenticated;"
mutate "equipo: los suspendidos no se listan" 3300_list_org_members.sql \
  "where m.organization_id = p_org" "where m.status = 'active' and m.organization_id = p_org"

mutate "equipo de proyecto: cualquiera puede gestionar" 3400_can_manage_project_members.sql \
  "private.can_read_project(p_project) and private.has_project_permission(p_project, 'project.manage_members')" "true"
mutate "equipo de proyecto: basta con leer el proyecto" 3400_can_manage_project_members.sql \
  "private.has_project_permission(p_project, 'project.manage_members')" "private.has_project_permission(p_project, 'project.read')"
# (La guarda can_read_project es defensa en profundidad: quien tiene project.manage_members ya puede leer el proyecto,
#  así que quitarla no cambia el resultado observable; no se muta a propósito.)
mutate "equipo de proyecto: ejecutable por anon" 3400_can_manage_project_members.sql \
  "grant execute on function public.can_manage_project_members(uuid) to authenticated, service_role;" "grant execute on function public.can_manage_project_members(uuid) to anon, authenticated, service_role;"

echo "Mutaciones: $total · sobrevivientes: $survivors"
[ "$survivors" -eq 0 ]
