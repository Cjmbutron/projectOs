-- =============================================================================
-- 3200 · Importación de actividades con estructura WBS (esquema numerado)
--
-- import_outline(p_project, p_groups, p_rows) crea en UNA transacción los grupos de la WBS
-- y las actividades, colgando cada actividad de su grupo. Reutiliza import_activities
-- (dependencias, validaciones y atomicidad) y wbs_add_node (códigos automáticos).
--
-- SECURITY INVOKER: la base decide con los permisos de la persona. Quien importa necesita
-- schedule.edit (actividades) y, si el archivo crea grupos, scope.edit (WBS). Un error en
-- cualquier punto revierte todo: o entra el archivo completo o no entra nada.
--
-- p_groups: [{ "key": "1.3", "parent": "1" | null, "name": "Etapa 2" }]   (padres antes que hijos)
-- p_rows:   [{ "ref": "...", "name": "...", "duration": 3, "group": "1.3" | null, "predecessors": [...] }]
-- Un grupo que ya existe con el mismo nombre bajo el mismo padre se reutiliza (sin distinguir
-- mayúsculas ni espacios sobrantes); los demás se crean al final de sus hermanos.
-- =============================================================================
create function public.import_outline(p_project uuid, p_groups jsonb, p_rows jsonb)
returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  v_g        jsonb;
  v_r        jsonb;
  v_key      text;
  v_pkey     text;
  v_name     text;
  v_parent   uuid;
  v_id       uuid;
  v_ids      jsonb := '{}'::jsonb;
  v_i        integer := 0;
  v_base     integer;
  v_created  integer := 0;
  v_reused   integer := 0;
  v_res      jsonb := jsonb_build_object('activities', 0, 'dependencies', 0);
begin
  if not public.can_edit_schedule(p_project) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_groups is null or jsonb_typeof(p_groups) <> 'array' or p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'import_invalid' using errcode = 'P0001', detail = 'Formato inválido.';
  end if;
  if jsonb_array_length(p_groups) + jsonb_array_length(p_rows) = 0 then
    raise exception 'import_invalid' using errcode = 'P0001', detail = 'El archivo no tiene filas.';
  end if;
  if jsonb_array_length(p_groups) > 1000 then
    raise exception 'import_invalid' using errcode = 'P0001', detail = 'Máximo 1000 grupos por importación.';
  end if;

  -- Grupos: padres primero
  for v_g in select * from jsonb_array_elements(p_groups) loop
    v_i := v_i + 1;
    if jsonb_typeof(v_g) <> 'object' then
      raise exception 'import_invalid' using errcode = 'P0001', detail = format('Grupo %s: formato inválido.', v_i);
    end if;
    v_key := btrim(coalesce(v_g ->> 'key', ''));
    v_name := regexp_replace(btrim(coalesce(v_g ->> 'name', '')), '\s+', ' ', 'g');
    if v_key = '' or char_length(v_key) > 64 then
      raise exception 'import_invalid' using errcode = 'P0001', detail = format('Grupo %s: código vacío o demasiado largo.', v_i);
    end if;
    if v_ids ? v_key then
      raise exception 'import_invalid' using errcode = 'P0001', detail = format('Grupo %s: código repetido «%s».', v_i, v_key);
    end if;
    if char_length(v_name) not between 1 and 200 then
      raise exception 'import_invalid' using errcode = 'P0001', detail = format('Grupo «%s»: nombre vacío o de más de 200 caracteres.', v_key);
    end if;
    v_pkey := nullif(btrim(coalesce(v_g ->> 'parent', '')), '');
    v_parent := null;
    if v_pkey is not null then
      if not (v_ids ? v_pkey) then
        raise exception 'import_invalid' using errcode = 'P0001', detail = format('Grupo «%s»: su grupo padre «%s» no está antes en el archivo.', v_key, v_pkey);
      end if;
      v_parent := (v_ids ->> v_pkey)::uuid;
    end if;

    select n.id into v_id from public.wbs_nodes n
     where n.project_id = p_project and n.parent_id is not distinct from v_parent
       and lower(btrim(n.name)) = lower(v_name)
     order by n.position limit 1;
    if v_id is null then
      v_id := public.wbs_add_node(p_project, v_parent, v_name);
      v_created := v_created + 1;
    else
      v_reused := v_reused + 1;
    end if;
    v_ids := v_ids || jsonb_build_object(v_key, v_id);
  end loop;

  -- Actividades (y dependencias) con la misma lógica de siempre
  if jsonb_array_length(p_rows) > 0 then
    select coalesce(max(sort_order), 0) into v_base from public.activities where project_id = p_project;
    v_res := public.import_activities(p_project, p_rows);
    v_i := 0;
    for v_r in select * from jsonb_array_elements(p_rows) loop
      v_i := v_i + 1;
      v_key := nullif(btrim(coalesce(v_r ->> 'group', '')), '');
      if v_key is null then continue; end if;
      if not (v_ids ? v_key) then
        raise exception 'import_invalid' using errcode = 'P0001', detail = format('Fila %s: el grupo «%s» no existe en el archivo.', v_i, v_key);
      end if;
      update public.activities set wbs_node_id = (v_ids ->> v_key)::uuid
       where project_id = p_project and sort_order = v_base + v_i;
    end loop;
  end if;

  return jsonb_build_object('activities', (v_res ->> 'activities')::integer, 'dependencies', (v_res ->> 'dependencies')::integer,
                            'groups_created', v_created, 'groups_reused', v_reused);
end $$;

revoke all on function public.import_outline(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.import_outline(uuid, jsonb, jsonb) to authenticated;
