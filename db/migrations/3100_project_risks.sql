-- =============================================================================
-- 3100 · Registro de riesgos del proyecto
--
-- Cada riesgo tiene número propio dentro del proyecto (R-01, R-02…), probabilidad e impacto de 1 a 5,
-- puntaje = probabilidad × impacto, estado, respuesta (mitigar, evitar, transferir, aceptar), mitigación,
-- responsable (debe ser miembro del proyecto) y fecha límite.
-- Reglas (las mismas de las notas, porque un riesgo puede contener opiniones internas):
--  · Leen solo miembros internos activos con acceso al proyecto; un cliente o un externo no los ve.
--  · Escriben quienes tienen schedule.edit o rol PM / líder técnico / colaborador en el proyecto.
--  · Edita el autor, el responsable del riesgo o quien tiene schedule.edit; borra el autor o schedule.edit.
--  · En un proyecto cerrado o cancelado el registro queda en solo lectura.
-- =============================================================================
create table public.project_risks (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  project_id      uuid not null,
  number          integer not null default 0,
  title           text not null check (btrim(title) <> '' and char_length(title) <= 200),
  description     text check (char_length(description) <= 2000),
  probability     smallint not null check (probability between 1 and 5),
  impact          smallint not null check (impact between 1 and 5),
  score           smallint generated always as (probability * impact) stored,
  status          text not null default 'open' check (status in ('open', 'mitigating', 'closed', 'materialized')),
  response        text check (response in ('mitigate', 'avoid', 'transfer', 'accept')),
  mitigation      text check (char_length(mitigation) <= 2000),
  owner_id        uuid references public.profiles (id) on delete set null,
  due_date        date,
  author_id       uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  foreign key (project_id, organization_id) references public.projects (id, organization_id) on delete cascade,
  unique (project_id, number)
);
create index project_risks_project_idx on public.project_risks (project_id, score desc);
select private.harden_table('public.project_risks');

-- Número correlativo por proyecto (se serializa por proyecto para que dos altas simultáneas no choquen).
create function private.risk_before_write() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtextextended(new.project_id::text, 3100));
    select coalesce(max(r.number), 0) + 1 into new.number from public.project_risks r where r.project_id = new.project_id;
  else
    new.number := old.number;
  end if;
  if new.owner_id is not null and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id) then
    if not exists (select 1 from public.project_members pm where pm.project_id = new.project_id and pm.user_id = new.owner_id) then
      raise exception 'risk_owner_not_member' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
revoke all on function private.risk_before_write() from public, anon, authenticated;
create trigger project_risks_before before insert or update on public.project_risks
  for each row execute function private.risk_before_write();
create trigger project_risks_touch before update on public.project_risks
  for each row execute function private.touch_updated_at();
create trigger project_risks_audit after insert or update or delete on public.project_risks
  for each row execute function private.audit_trigger();

grant select on public.project_risks to authenticated;
grant insert (organization_id, project_id, title, description, probability, impact, status, response, mitigation, owner_id, due_date)
  on public.project_risks to authenticated;
grant update (title, description, probability, impact, status, response, mitigation, owner_id, due_date) on public.project_risks to authenticated;
grant delete on public.project_risks to authenticated;

create policy project_risks_read on public.project_risks for select to authenticated
  using (private.can_read_notes(project_id));
create policy project_risks_insert on public.project_risks for insert to authenticated
  with check (private.can_write_notes(project_id) and author_id = auth.uid() and private.project_is_writable(project_id));
create policy project_risks_update on public.project_risks for update to authenticated
  using (private.project_is_writable(project_id) and private.can_write_notes(project_id)
         and (author_id = auth.uid() or owner_id = auth.uid() or coalesce(private.has_project_permission(project_id, 'schedule.edit'), false)))
  with check (private.project_is_writable(project_id) and private.can_write_notes(project_id));
create policy project_risks_delete on public.project_risks for delete to authenticated
  using (private.project_is_writable(project_id) and private.can_read_notes(project_id)
         and ((author_id = auth.uid() and private.can_write_notes(project_id))
              or coalesce(private.has_project_permission(project_id, 'schedule.edit'), false)));
