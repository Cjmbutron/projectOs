-- Fecha límite de los hitos (migración 3000)
do $$
declare
  v_org uuid := t.fx('org_a'); v_p uuid; v_m uuid; v_t uuid;
begin
  perform t.as_user('pm_a');
  v_p := public.create_project(v_org, 'DLN-P', 'Fecha límite', t.uid('pm_a'), 'predictive');
  perform public.add_project_member(v_p, t.uid('member_a'), private.role_id('project', 'contributor'));
  insert into public.activities (organization_id, project_id, name, duration, deadline) values (v_org, v_p, 'Hito con límite', 0, '2026-12-15') returning id into v_m;
  insert into public.activities (organization_id, project_id, name, duration) values (v_org, v_p, 'Tarea', 3) returning id into v_t;

  perform t.eq('el hito guarda su fecha límite', (select deadline from public.activities where id = v_m), '2026-12-15'::date);
  perform t.ok('por defecto no hay fecha límite', (select deadline is null from public.activities where id = v_t));
  perform t.lives('se puede cambiar', format('update public.activities set deadline = %L where id = %L', '2026-12-20', v_m));
  perform t.lives('se puede quitar', format('update public.activities set deadline = null where id = %L', v_m));
  perform t.throws('una tarea (duración > 0) no admite fecha límite',
    format('update public.activities set deadline = %L where id = %L', '2026-12-20', v_t), '23514');
  perform t.throws('no se puede crear una tarea con fecha límite',
    format('insert into public.activities (organization_id, project_id, name, duration, deadline) values (%L, %L, %L, 2, %L)', v_org, v_p, 'Mala', '2026-12-20'), '23514');
  perform t.lives('con fecha límite, el hito no puede volverse tarea sin quitarla… (se quita en la misma sentencia)',
    format('update public.activities set duration = 2, deadline = null where id = %L', v_m));
  perform t.lives('y vuelve a ser hito', format('update public.activities set duration = 0, deadline = %L where id = %L', '2026-12-31', v_m));
  perform t.throws('cambiar la duración conservando la fecha límite se rechaza',
    format('update public.activities set duration = 4 where id = %L', v_m), '23514');

  -- Cambiar la fecha límite no invalida el cronograma calculado
  perform t.reset();
  update public.project_schedules set computed_version = schedule_version where project_id = v_p;
  perform t.as_user('pm_a');
  perform t.lives('cambia la fecha límite', format('update public.activities set deadline = %L where id = %L', '2027-01-05', v_m));
  perform t.ok('no marca el cronograma como desactualizado',
    (select computed_version = schedule_version from public.project_schedules where project_id = v_p));

  -- Permisos: un colaborador sin schedule.edit no la cambia
  perform t.as_user('member_a');
  perform t.eq('un colaborador no cambia la fecha límite (0 filas)', t.affected(format('update public.activities set deadline = %L where id = %L', '2027-02-01', v_m)), 0::bigint);
  perform t.eq('la fecha no cambió', (select deadline from public.activities where id = v_m), '2027-01-05'::date);
end $$;
