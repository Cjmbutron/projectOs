-- 3000 · Fecha límite opcional de los hitos (compromiso con el cliente), informativa: no mueve el cronograma.
-- Solo los hitos (duración 0) pueden tenerla; la aplicación avisa si el hito se calcula después de su fecha límite
-- o si ya pasó sin cumplirse. Quién la cambia: el mismo permiso que edita la actividad (schedule.edit).
alter table public.activities add column deadline date;
alter table public.activities add constraint activities_deadline_only_milestone
  check (deadline is null or duration = 0);
comment on column public.activities.deadline is 'Fecha límite opcional de un hito (duración 0). Informativa: el motor de cronograma no la usa.';
grant insert (deadline) on public.activities to authenticated;
grant update (deadline) on public.activities to authenticated;
