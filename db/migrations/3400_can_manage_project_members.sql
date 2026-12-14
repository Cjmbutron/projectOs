-- =============================================================================
-- 3400 · ¿Puede gestionar los miembros del proyecto? (pestaña «Equipo» del proyecto)
--
-- Misma forma que can_edit_schedule / can_edit_scope: solo informa a la pantalla qué botones mostrar;
-- add_project_member, change_project_member_role, remove_project_member e invite_member vuelven a
-- comprobar el permiso project.manage_members en la base de datos.
-- =============================================================================
create function public.can_manage_project_members(p_project uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(private.can_read_project(p_project) and private.has_project_permission(p_project, 'project.manage_members'), false)
$$;
revoke all on function public.can_manage_project_members(uuid) from public, anon;
grant execute on function public.can_manage_project_members(uuid) to authenticated, service_role;
