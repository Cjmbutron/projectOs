-- list_org_members: listado con correo solo para quien tiene org.members.read.
do $$
declare
  v_org uuid := t.fx('org_a'); v_n bigint; v_row record; v_email text;
begin
  perform t.ok('list_org_members es SECURITY DEFINER con search_path fijo', (select prosecdef and proconfig is not null from pg_proc where oid = 'public.list_org_members(uuid)'::regprocedure));

  select u.email::text into v_email from auth.users u where u.id = t.uid('member_a');
  perform t.as_user('owner_a');
  select count(*) into v_n from public.list_org_members(v_org);
  perform t.ok('owner ve a todos los miembros de su organización', v_n >= 5);
  perform t.ok('incluye el correo', exists (select 1 from public.list_org_members(v_org) m where m.user_id = t.uid('member_a') and m.email like '%@%'));
  perform t.eq('el correo es el de la cuenta', (select m.email from public.list_org_members(v_org) m where m.user_id = t.uid('member_a')), v_email);
  perform t.ok('incluye nombre y tipo de membresía', exists (select 1 from public.list_org_members(v_org) m where m.user_id = t.uid('member_a') and m.membership_type = 'internal' and m.display_name is not null));
  perform t.eq('solo miembros de esa organización', (select count(*) from public.list_org_members(v_org) m where not exists (select 1 from public.organization_members o where o.organization_id = v_org and o.user_id = m.user_id)), 0::bigint);
  perform t.ok('no aparece nadie de otra organización', not exists (select 1 from public.list_org_members(v_org) m where m.user_id = t.uid('owner_b')));

  perform t.as_user('admin_a');
  perform t.lives('admin también lo lista', format('select * from public.list_org_members(%L)', v_org));

  -- Suspendidos: siguen listados (para poder reactivarlos) pero al final
  perform t.as_user('owner_a');
  perform public.set_member_status(v_org, t.uid('member_a'), 'suspended');
  select * into v_row from public.list_org_members(v_org) m where m.user_id = t.uid('member_a');
  perform t.eq('un suspendido sigue en la lista con su estado', v_row.status, 'suspended');
  perform t.ok('y con la fecha de suspensión', v_row.suspended_at is not null);
  perform t.eq('los activos van primero (el último es el suspendido)', (select m.user_id from public.list_org_members(v_org) m offset (select count(*) - 1 from public.list_org_members(v_org))), t.uid('member_a'));
  perform public.set_member_status(v_org, t.uid('member_a'), 'active');

  -- Quien lee pero no invita: ve la lista sin correos
  perform t.as_user('member_a');
  perform t.ok('un miembro común ve la lista', (select count(*) from public.list_org_members(v_org)) >= 5);
  perform t.eq('pero sin correos', (select count(*) from public.list_org_members(v_org) m where m.email is not null), 0::bigint);
  perform t.as_user('pm_a');
  perform t.eq('un PM de organización tampoco ve correos', (select count(*) from public.list_org_members(v_org) m where m.email is not null), 0::bigint);
  perform t.as_user('auditor_a');
  perform t.eq('un auditor tampoco ve correos', (select count(*) from public.list_org_members(v_org) m where m.email is not null), 0::bigint);

  -- Sin permiso de lectura: error, no lista vacía
  perform t.as_user('ext_a');
  perform t.throws('un externo no lista', format('select * from public.list_org_members(%L)', v_org), 'forbidden');
  perform t.as_user('owner_b');
  perform t.throws('el owner de otra organización no lista', format('select * from public.list_org_members(%L)', v_org), 'forbidden');
  perform t.as_anon();
  perform t.throws('anon no ejecuta la función', format('select * from public.list_org_members(%L)', v_org), '42501');
  perform t.reset();
end $$;
