-- Importación con estructura WBS (import_outline): grupos + actividades en una transacción.
do $$
declare
  v_org uuid := t.fx('org_a'); v_p uuid; v_res jsonb; v_n bigint; v_w bigint; v_st text;
  v_groups jsonb := '[
    {"key":"1","parent":null,"name":"Fase 2"},
    {"key":"1.1","parent":"1","name":"Etapa 1"},
    {"key":"1.3","parent":"1","name":"  Etapa   2 "},
    {"key":"1.3.1","parent":"1.3","name":"Frente SBO"}]';
  v_rows jsonb := '[
    {"ref":"1.1.1","name":"Sesión de inicio","duration":1,"group":"1.1","predecessors":[]},
    {"ref":"1.1.2","name":"Fin Etapa 1","duration":0,"group":"1.1","predecessors":[{"ref":"1.1.1"}]},
    {"ref":"1.3.1.1","name":"Revisión interna","duration":3,"group":"1.3.1","predecessors":[{"ref":"1.1.2","type":"SS","lag":2}]},
    {"ref":"suelta","name":"Sin grupo","duration":2,"group":null}]';
begin
  perform t.ok('import_outline es SECURITY INVOKER', not (select prosecdef from pg_proc where oid = 'public.import_outline(uuid, jsonb, jsonb)'::regprocedure));
  perform t.as_user('pm_a');
  v_p := public.create_project(v_org, 'OUT-1', 'Esquema', t.uid('pm_a'), 'predictive');
  perform public.add_project_member(v_p, t.uid('member_a'), private.role_id('project', 'contributor'));
  perform public.add_project_member(v_p, t.uid('ext_a'), private.role_id('project', 'viewer'));

  v_res := public.import_outline(v_p, v_groups, v_rows);
  perform t.eq('crea 4 grupos', v_res ->> 'groups_created', '4');
  perform t.eq('no reutiliza ninguno la primera vez', v_res ->> 'groups_reused', '0');
  perform t.eq('crea 4 actividades', v_res ->> 'activities', '4');
  perform t.eq('crea 2 dependencias', v_res ->> 'dependencies', '2');
  perform t.eq('códigos de WBS automáticos y jerarquía', (select string_agg(code || ' ' || name, ' | ' order by string_to_array(code, '.')::int[]) from public.wbs_nodes where project_id = v_p),
    '1 Fase 2 | 1.1 Etapa 1 | 1.2 Etapa 2 | 1.2.1 Frente SBO');
  perform t.eq('el nombre se limpia (espacios)', t.count_of(format($q$select 1 from public.wbs_nodes where project_id = %L and name = 'Etapa 2'$q$, v_p)), 1::bigint);
  perform t.eq('cada actividad cuelga de su grupo', (select string_agg(a.name || '@' || coalesce(n.name, '-'), ', ' order by a.sort_order)
     from public.activities a left join public.wbs_nodes n on n.id = a.wbs_node_id where a.project_id = v_p),
    'Sesión de inicio@Etapa 1, Fin Etapa 1@Etapa 1, Revisión interna@Frente SBO, Sin grupo@-');
  perform t.eq('la duración 0 es hito', t.count_of(format('select 1 from public.activities where project_id = %L and is_milestone and name = %L', v_p, 'Fin Etapa 1')), 1::bigint);
  perform t.eq('tipo y desfase conservados', t.count_of(format($q$select 1 from public.activity_dependencies d join public.activities s on s.id = d.successor_id
     where d.project_id = %L and s.name = 'Revisión interna' and d.type = 'SS' and d.lag = 2$q$, v_p)), 1::bigint);

  -- Segunda importación: reutiliza los grupos con el mismo nombre y padre (sin distinguir mayúsculas)
  v_res := public.import_outline(v_p, '[{"key":"a","parent":null,"name":"FASE 2"},{"key":"b","parent":"a","name":"Etapa 3"}]',
    '[{"ref":"x","name":"Nueva","duration":1,"group":"b"},{"ref":"y","name":"Otra","duration":1,"group":"a"}]');
  perform t.eq('reutiliza 1 grupo', v_res ->> 'groups_reused', '1');
  perform t.eq('crea 1 grupo nuevo', v_res ->> 'groups_created', '1');
  perform t.eq('quedan 5 grupos en total (sin duplicar)', t.count_of(format('select 1 from public.wbs_nodes where project_id = %L', v_p)), 5::bigint);
  perform t.eq('el grupo nuevo cuelga del reutilizado', (select code from public.wbs_nodes where project_id = v_p and name = 'Etapa 3'), '1.3');
  perform t.eq('las actividades nuevas van al final', (select string_agg(name, ',' order by sort_order) from (select name, sort_order from public.activities where project_id = v_p order by sort_order desc limit 2) s), 'Nueva,Otra');

  -- Mismo nombre pero otro padre: es otro grupo
  v_res := public.import_outline(v_p, '[{"key":"r","parent":null,"name":"Etapa 1"}]', '[]');
  perform t.eq('mismo nombre bajo otro padre no se reutiliza', v_res ->> 'groups_created', '1');
  perform t.eq('y no se reutiliza ninguno', v_res ->> 'groups_reused', '0');

  -- Solo grupos (sin actividades) también es válido
  v_res := public.import_outline(v_p, '[{"key":"v","parent":null,"name":"Grupo vacío"}]', '[]');
  perform t.eq('solo grupos: crea el grupo', v_res ->> 'groups_created', '1');
  perform t.eq('solo grupos: 0 actividades', v_res ->> 'activities', '0');
  -- Solo actividades también
  v_res := public.import_outline(v_p, '[]', '[{"ref":"z","name":"Solo actividad","duration":1}]');
  perform t.eq('solo actividades', v_res ->> 'activities', '1');

  -- Atomicidad: un error al final no deja grupos ni actividades
  select count(*) into v_n from public.activities where project_id = v_p;
  select count(*) into v_w from public.wbs_nodes where project_id = v_p;
  perform t.throws('predecesora inexistente revierte todo', format('select public.import_outline(%L, %L, %L)', v_p,
    '[{"key":"n1","parent":null,"name":"Nuevo grupo"}]', '[{"ref":"a","name":"A","duration":1,"group":"n1"},{"ref":"b","name":"B","duration":1,"predecessors":[{"ref":"zzz"}]}]'), 'import_invalid');
  perform t.eq('error → no entran actividades', (select count(*) from public.activities where project_id = v_p), v_n);
  perform t.eq('error → no entran grupos', (select count(*) from public.wbs_nodes where project_id = v_p), v_w);
  perform t.throws('ciclo revierte todo', format('select public.import_outline(%L, %L, %L)', v_p,
    '[{"key":"n1","parent":null,"name":"Otro grupo"}]', '[{"ref":"a","name":"A","duration":1,"group":"n1","predecessors":[{"ref":"b"}]},{"ref":"b","name":"B","duration":1,"predecessors":[{"ref":"a"}]}]'), 'dependency_cycle');
  perform t.eq('ciclo → no entran grupos', (select count(*) from public.wbs_nodes where project_id = v_p), v_w);

  -- Validaciones de grupos y filas
  perform t.throws('grupo con padre que no está antes', format('select public.import_outline(%L, %L, %L)', v_p, '[{"key":"h","parent":"p","name":"H"}]', '[]'), 'import_invalid');
  perform t.throws('código de grupo repetido', format('select public.import_outline(%L, %L, %L)', v_p, '[{"key":"h","parent":null,"name":"H"},{"key":"h","parent":null,"name":"I"}]', '[]'), 'import_invalid');
  perform t.throws('nombre de grupo vacío', format('select public.import_outline(%L, %L, %L)', v_p, '[{"key":"h","parent":null,"name":"  "}]', '[]'), 'import_invalid');
  perform t.throws('nombre de grupo de más de 200', format('select public.import_outline(%L, %L, %L)', v_p, jsonb_build_array(jsonb_build_object('key','h','parent',null,'name',repeat('x',201))), '[]'), 'import_invalid');
  perform t.throws('actividad con grupo inexistente', format('select public.import_outline(%L, %L, %L)', v_p, '[]', '[{"ref":"a","name":"A","duration":1,"group":"nope"}]'), 'import_invalid');
  perform t.eq('grupo inexistente → no entra la actividad', (select count(*) from public.activities where project_id = v_p), v_n);
  perform t.throws('sin filas ni grupos', format('select public.import_outline(%L, %L, %L)', v_p, '[]', '[]'), 'import_invalid');
  perform t.throws('grupos no es arreglo', format('select public.import_outline(%L, %L, %L)', v_p, '{"a":1}', '[]'), 'import_invalid');
  perform t.throws('más de 1000 grupos', format('select public.import_outline(%L, (select jsonb_agg(jsonb_build_object(%L, g::text, %L, null, %L, %L)) from generate_series(1,1001) g), %L)', v_p, 'key', 'parent', 'name', 'G', '[]'), 'import_invalid');

  -- Profundidad: la WBS no admite más de 10 niveles
  perform t.throws('más de 10 niveles de WBS', format('select public.import_outline(%L, (select jsonb_agg(jsonb_build_object(%L, g::text, %L, case when g = 1 then null else (g - 1)::text end, %L, %L || g)) from generate_series(1,11) g), %L)', v_p, 'key', 'parent', 'name', 'Nivel ', '[]'), 'wbs_too_deep');
  perform t.eq('nada quedó de los 11 niveles', (select count(*) from public.wbs_nodes where project_id = v_p), v_w);

  -- Autorización
  perform t.as_user('member_a');
  perform t.throws('contributor no importa', format('select public.import_outline(%L, %L, %L)', v_p, v_groups, v_rows), 'forbidden');
  perform t.as_user('ext_a');
  perform t.throws('visor no importa', format('select public.import_outline(%L, %L, %L)', v_p, v_groups, v_rows), 'forbidden');
  perform t.as_user('owner_b');
  perform t.throws('otra organización no importa', format('select public.import_outline(%L, %L, %L)', v_p, v_groups, v_rows), 'forbidden');
  perform t.as_anon();
  perform t.throws('anon no ejecuta la función', format('select public.import_outline(%L, %L, %L)', v_p, v_groups, v_rows), '42501');
  perform t.reset();

  -- Proyecto cerrado: solo lectura
  perform t.as_user('pm_a');
  foreach v_st in array array['proposed','approved','planning','executing','closing','closed'] loop perform public.change_project_status(v_p, v_st); end loop;
  perform t.throws('proyecto cerrado no admite importar', format('select public.import_outline(%L, %L, %L)', v_p, '[{"key":"c","parent":null,"name":"C"}]', '[]'), 'forbidden');
  perform t.reset();
end $$;
