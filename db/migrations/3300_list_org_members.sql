-- =============================================================================
-- 3300 · Listado de miembros de la organización (pantalla «Equipo»)
--
-- profiles no guarda el correo y auth.users no es legible desde la app, así que el listado se
-- entrega por función. Lo lista quien tiene org.members.read (como ya podía leer organization_members);
-- el CORREO solo lo ve quien puede invitar (org.members.invite: owner y admin); el resto lo recibe en
-- nulo. Sin org.members.read: error de permiso, no una lista vacía.
-- =============================================================================
create function public.list_org_members(p_org uuid)
returns table (
  user_id uuid, display_name text, email text, membership_type text,
  role_id uuid, status text, joined_at timestamptz, suspended_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_auth();
  if not private.has_org_permission(p_org, 'org.members.read') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    select m.user_id, p.display_name,
           case when private.has_org_permission(p_org, 'org.members.invite') then u.email::text end,
           m.membership_type,
           m.role_id, m.status, m.joined_at, m.suspended_at
      from public.organization_members m
      join auth.users u on u.id = m.user_id
      left join public.profiles p on p.id = m.user_id
     where m.organization_id = p_org
     order by (m.status = 'active') desc, lower(coalesce(p.display_name, u.email::text)), m.joined_at;
end $$;

revoke all on function public.list_org_members(uuid) from public, anon;
grant execute on function public.list_org_members(uuid) to authenticated;
