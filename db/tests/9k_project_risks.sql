-- Registro de riesgos (migración 3100).
do $$
declare
  v_org uuid := t.fx('org_a'); v_p uuid; v_p2 uuid; v_pc uuid; v_r1 uuid; v_r2 uuid; v_r3 uuid; v_rc uuid;
  v_ins text := 'insert into public.project_risks (organization_id, project_id, title, probability, impact) values (%L, %L, %L, %s, %s)';
begin
  perform t.as_user('pm_a');
  v_p := public.create_project(v_org, 'RSK-1', 'Riesgos', t.uid('pm_a'), 'predictive');
  perform public.add_project_member(v_p, t.uid('member_a'), private.role_id('project', 'contributor'));
  perform public.add_project_member(v_p, t.uid('auditor_a'), private.role_id('project', 'team_lead'));
  perform public.add_project_member(v_p, t.uid('portfolio_a'), private.role_id('project', 'viewer'));
  perform public.add_project_member(v_p, t.uid('ext_a'), private.role_id('project', 'viewer'));

  -- ---- Escribir y numerar ----
  perform t.as_user('member_a');
  perform t.lives('un colaborador registra un riesgo', format(v_ins, v_org, v_p, 'Retraso del proveedor', 4, 5));
  select id into v_r1 from public.project_risks where project_id = v_p;
  perform t.eq('el primero es el 1', (select number from public.project_risks where id = v_r1), 1);
  perform t.eq('el puntaje es probabilidad por impacto', (select score from public.project_risks where id = v_r1), 20::smallint);
  perform t.eq('nace abierto', (select status from public.project_risks where id = v_r1), 'open');
  perform t.eq('queda a su nombre', (select author_id = t.uid('member_a') from public.project_risks where id = v_r1), true);
  perform t.as_user('auditor_a');
  perform t.lives('el líder técnico registra otro', format(v_ins, v_org, v_p, 'Rotación del equipo', 2, 3));
  select id into v_r2 from public.project_risks where title = 'Rotación del equipo';
  perform t.eq('el segundo es el 2', (select number from public.project_risks where id = v_r2), 2);
  perform t.as_user('pm_a');
  perform t.lives('el PM registra otro', format(v_ins, v_org, v_p, 'Cambio de alcance', 3, 3));
  select id into v_r3 from public.project_risks where title = 'Cambio de alcance';
  perform t.eq('el tercero es el 3', (select number from public.project_risks where id = v_r3), 3);
  v_p2 := public.create_project(v_org, 'RSK-2', 'Otro', t.uid('pm_a'), 'predictive');
  perform t.lives('otro proyecto empieza en 1', format(v_ins, v_org, v_p2, 'Solo', 1, 1));
  perform t.eq('numeración independiente por proyecto', (select number from public.project_risks where title = 'Solo'), 1);
  perform t.throws('no se puede fijar el número', format('insert into public.project_risks (organization_id, project_id, title, probability, impact, number) values (%L,%L,''x'',1,1,9)', v_org, v_p), '42501');
  perform t.throws('título vacío no vale', format(v_ins, v_org, v_p, '  ', 1, 1), '23514');
  perform t.throws('probabilidad 0 no vale', format(v_ins, v_org, v_p, 'x', 0, 1), '23514');
  perform t.throws('probabilidad 6 no vale', format(v_ins, v_org, v_p, 'x', 6, 1), '23514');
  perform t.throws('impacto 0 no vale', format(v_ins, v_org, v_p, 'x', 1, 0), '23514');
  perform t.throws('impacto 6 no vale', format(v_ins, v_org, v_p, 'x', 1, 6), '23514');
  perform t.throws('título de 201 caracteres no vale', format(v_ins, v_org, v_p, repeat('x', 201), 1, 1), '23514');
  perform t.lives('título de 200 caracteres sí', format(v_ins, v_org, v_p, repeat('x', 200), 1, 1));
  perform t.throws('estado inventado no vale', format('insert into public.project_risks (organization_id, project_id, title, probability, impact, status) values (%L,%L,''x'',1,1,''raro'')', v_org, v_p), '23514');
  perform t.throws('respuesta inventada no vale', format('insert into public.project_risks (organization_id, project_id, title, probability, impact, response) values (%L,%L,''x'',1,1,''raro'')', v_org, v_p), '23514');
  perform t.throws('el puntaje no se escribe', format('insert into public.project_risks (organization_id, project_id, title, probability, impact, score) values (%L,%L,''x'',1,1,5)', v_org, v_p), '428C9');
  perform t.throws('no se puede poner otro autor', format('insert into public.project_risks (organization_id, project_id, title, probability, impact, author_id) values (%L,%L,''x'',1,1,%L)', v_org, v_p, t.uid('auditor_a')), '42501');
  perform t.throws('organización que no es la del proyecto', format(v_ins, t.fx('org_b'), v_p, 'x', 1, 1), '23503');

  -- ---- Responsable ----
  perform t.lives('responsable miembro del proyecto',
    format('update public.project_risks set owner_id = %L where id = %L', t.uid('member_a'), v_r1));
  perform t.throws('responsable que no es miembro', format('update public.project_risks set owner_id = %L where id = %L', t.uid('owner_b'), v_r1), 'P0001');
  perform t.throws('alta con responsable que no es miembro',
    format('insert into public.project_risks (organization_id, project_id, title, probability, impact, owner_id) values (%L,%L,''x'',1,1,%L)', v_org, v_p, t.uid('owner_b')), 'P0001');

  -- ---- Quién no escribe ----
  perform t.as_user('portfolio_a');
  perform t.throws('un visor no registra', format(v_ins, v_org, v_p, 'x', 1, 1), '42501');
  perform t.as_user('ext_a');
  perform t.throws('un externo no registra', format(v_ins, v_org, v_p, 'x', 1, 1), '42501');
  perform t.as_user('owner_b');
  perform t.throws('otra organización no registra', format(v_ins, v_org, v_p, 'x', 1, 1), '42501');
  perform t.as_anon();
  perform t.throws('sin sesión no registra', format(v_ins, v_org, v_p, 'x', 1, 1));

  -- ---- Leer ----
  perform t.as_user('member_a');
  perform t.eq('un colaborador ve los del proyecto', t.count_of(format('select 1 from public.project_risks where project_id = %L', v_p)), 4::bigint);
  perform t.as_user('portfolio_a');
  perform t.eq('un visor interno los lee', t.count_of(format('select 1 from public.project_risks where project_id = %L', v_p)), 4::bigint);
  perform t.as_user('ext_a');
  perform t.eq('un externo no ve ninguno', t.count_of('select 1 from public.project_risks'), 0::bigint);
  perform t.as_user('owner_b');
  perform t.eq('otra organización no ve ninguno', t.count_of('select 1 from public.project_risks'), 0::bigint);
  perform t.as_anon();
  perform t.throws('sin sesión no lee', 'select 1 from public.project_risks', '42501');

  -- ---- Editar ----
  perform t.as_user('member_a');
  perform t.eq('el autor edita el suyo', t.affected(format('update public.project_risks set status = ''mitigating'', response = ''mitigate'', mitigation = ''Segundo proveedor'' where id = %L', v_r1)), 1::bigint);
  perform t.eq('el cambio de probabilidad recalcula el puntaje', t.affected(format('update public.project_risks set probability = 2 where id = %L', v_r1)), 1::bigint);
  perform t.eq('puntaje recalculado', (select score from public.project_risks where id = v_r1), 10::smallint);
  perform t.eq('un colaborador no edita el de otro (0 filas)', t.affected(format('update public.project_risks set status = ''closed'' where id = %L', v_r2)), 0::bigint);
  perform t.throws('el número no se cambia', format('update public.project_risks set number = 7 where id = %L', v_r1), '42501');
  perform t.throws('el autor no se cambia', format('update public.project_risks set author_id = %L where id = %L', t.uid('pm_a'), v_r1), '42501');
  perform t.as_user('pm_a');
  perform t.eq('quien tiene schedule.edit edita cualquiera', t.affected(format('update public.project_risks set status = ''closed'' where id = %L', v_r2)), 1::bigint);
  perform t.throws('el riesgo no se pasa a otro proyecto', format('update public.project_risks set project_id = %L where id = %L', v_p2, v_r1), '42501');
  -- el responsable también puede editar
  perform t.lives('el PM asigna a un colaborador como responsable', format('update public.project_risks set owner_id = %L where id = %L', t.uid('member_a'), v_r2));
  perform t.as_user('member_a');
  perform t.eq('el responsable edita el riesgo asignado', t.affected(format('update public.project_risks set status = ''open'' where id = %L', v_r2)), 1::bigint);
  perform t.as_user('portfolio_a');
  perform t.eq('un visor no edita (0 filas)', t.affected(format('update public.project_risks set status = ''closed'' where id = %L', v_r1)), 0::bigint);
  perform t.as_user('ext_a');
  perform t.eq('un externo no edita (0 filas)', t.affected(format('update public.project_risks set status = ''closed'' where id = %L', v_r1)), 0::bigint);
  perform t.as_user('owner_b');
  perform t.eq('otra organización no edita (0 filas)', t.affected(format('update public.project_risks set status = ''closed'' where id = %L', v_r1)), 0::bigint);

  -- el número también se protege con el disparador (aunque alguien con más privilegios lo intente)
  perform t.reset();
  update public.project_risks set number = 77 where id = v_r1;
  perform t.eq('el número no cambia ni con privilegios altos', (select number from public.project_risks where id = v_r1), 1);

  -- ---- Borrar ----
  perform t.as_user('member_a');
  perform t.eq('un colaborador no borra el de otro (0 filas)', t.affected(format('delete from public.project_risks where id = %L', v_r3)), 0::bigint);
  perform t.eq('el autor borra el suyo', t.affected(format('delete from public.project_risks where id = %L', v_r1)), 1::bigint);
  perform t.as_user('pm_a');
  perform t.eq('quien tiene schedule.edit borra cualquiera', t.affected(format('delete from public.project_risks where id = %L', v_r2)), 1::bigint);
  perform t.lives('el número no se reutiliza hacia atrás: el siguiente es mayor que el máximo', format(v_ins, v_org, v_p, 'Nuevo', 1, 1));
  perform t.eq('numeración = máximo + 1', (select number from public.project_risks where title = 'Nuevo'), (select max(number) from public.project_risks where title <> 'Nuevo' and project_id = v_p) + 1);
  perform t.as_user('portfolio_a');
  perform t.eq('un visor no borra (0 filas)', t.affected(format('delete from public.project_risks where id = %L', v_r3)), 0::bigint);

  -- ---- Proyecto cerrado: solo lectura ----
  perform t.as_user('pm_a');
  v_pc := public.create_project(v_org, 'RSK-3', 'Cerrado', t.uid('pm_a'), 'predictive');
  perform t.lives('riesgo antes de cerrar', format(v_ins, v_org, v_pc, 'Antes', 1, 1));
  select id into v_rc from public.project_risks where project_id = v_pc;
  perform public.change_project_status(v_pc, 'proposed');
  perform public.change_project_status(v_pc, 'approved');
  perform public.change_project_status(v_pc, 'planning');
  perform public.change_project_status(v_pc, 'executing');
  perform public.change_project_status(v_pc, 'closing');
  perform public.change_project_status(v_pc, 'closed');
  perform t.throws('cerrado: no se registra', format(v_ins, v_org, v_pc, 'Después', 1, 1), '42501');
  perform t.eq('cerrado: no se edita (0 filas)', t.affected(format('update public.project_risks set status = ''closed'' where id = %L', v_rc)), 0::bigint);
  perform t.eq('cerrado: no se borra (0 filas)', t.affected(format('delete from public.project_risks where id = %L', v_rc)), 0::bigint);
  perform t.eq('cerrado: sigue legible', t.count_of(format('select 1 from public.project_risks where id = %L', v_rc)), 1::bigint);

  -- ---- Al borrar el proyecto se borran sus riesgos ----
  perform t.reset();
  delete from public.projects where id = v_pc;
  perform t.eq('sus riesgos se fueron con el proyecto', (select count(*) from public.project_risks where project_id = v_pc), 0::bigint);

  -- ---- Auditoría ----
  perform t.eq('altas auditadas', (select count(*) > 0 from public.audit_log where entity_table = 'project_risks' and action = 'insert'), true);
  perform t.eq('cambios auditados', (select count(*) > 0 from public.audit_log where entity_table = 'project_risks' and action = 'update'), true);
  perform t.eq('borrados auditados', (select count(*) > 0 from public.audit_log where entity_table = 'project_risks' and action = 'delete'), true);
end $$;
