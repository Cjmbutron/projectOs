-- can_manage_project_members: solo quien tiene project.manage_members en ESE proyecto.
do $$
declare
  v_org uuid := t.fx('org_a'); v_p uuid; v_q uuid;
begin
  perform t.ok('es SECURITY DEFINER con search_path fijo', (select prosecdef and proconfig is not null from pg_proc where oid = 'public.can_manage_project_members(uuid)'::regprocedure));
  perform t.as_user('pm_a');
  v_p := public.create_project(v_org, 'TEAM-1', 'Equipo 1', t.uid('pm_a'), 'predictive');
  v_q := public.create_project(v_org, 'TEAM-2', 'Equipo 2', t.uid('pm_a'), 'predictive');
  perform public.add_project_member(v_p, t.uid('member_a'), private.role_id('project', 'contributor'));
  perform public.add_project_member(v_p, t.uid('auditor_a'), private.role_id('project', 'team_lead'));
  perform public.add_project_member(v_p, t.uid('ext_a'), private.role_id('project', 'viewer'));

  perform t.ok('el PM del proyecto puede', public.can_manage_project_members(v_p));
  perform t.as_user('owner_a');
  perform t.ok('el owner de la organización puede', public.can_manage_project_members(v_p));
  perform t.as_user('admin_a');
  perform t.ok('el administrador de la organización puede', public.can_manage_project_members(v_p));
  perform t.as_user('member_a');
  perform t.ok('un colaborador no puede', not public.can_manage_project_members(v_p));
  perform t.as_user('auditor_a');
  perform t.ok('un líder técnico no puede', not public.can_manage_project_members(v_p));
  perform t.as_user('ext_a');
  perform t.ok('un visor externo no puede', not public.can_manage_project_members(v_p));
  perform t.as_user('member_a');
  perform t.ok('en un proyecto donde no es miembro devuelve falso (no error)', not public.can_manage_project_members(v_q));
  perform t.as_user('owner_b');
  perform t.ok('otra organización: falso', not public.can_manage_project_members(v_p));
  perform t.ok('proyecto inexistente: falso', not public.can_manage_project_members('00000000-0000-4000-8000-00000000dead'));
  perform t.as_anon();
  perform t.throws('anon no ejecuta la función', format('select public.can_manage_project_members(%L)', v_p), '42501');
  perform t.reset();
end $$;
