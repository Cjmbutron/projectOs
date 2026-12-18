import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ImportCsv, RecalcButton } from '@/components';
import { messageFor } from '@/lib/errors';
import { UUID_RE } from '@/lib/http';
import { loadRange, overloadedAmong, shortDate, type LoadRow } from '@/lib/load';
import { parseActivityEdit } from '@/lib/activity-edit';
import { buildOutline, compareCodes } from '@/lib/activity-groups';
import { formatDay, formatRange, isoDatePart, todayIso } from '@/lib/dates';
import { deadlineState, needsAttention } from '@/lib/milestones';
import { deviation, makeCalendar, plannedPercent, weightedAverage } from '@/lib/planned';
import { canReportProgress, parseProgress, progressErrorCode, STATUS_LABEL } from '@/lib/progress';
import { formatHours, parseAssignForm, resourceErrorCode } from '@/lib/resources';
import { parseDependencyForm } from '@/lib/schedule/dependency-form';
import { actLabel, DEP_TYPE_LABEL, depLabel, parseDependencyUpdate, parseOpen, predecessorCandidates, successorCandidates } from '@/lib/schedule/dep-candidates';
import { expandGroup, groupChoices, parseNodeValue } from '@/lib/schedule/group-deps';
import { addNote, deleteNote, editNote } from './board/notes-actions';
import { ActivityNotes } from '@/components/ActivityNotes';
import { CollapsibleRows } from '@/components/CollapsibleRows';
import { ProjectNav } from '@/components/ProjectNav';
import { ProgressPulse } from '@/components/ProgressPulse';
import { riskCountsByProject } from '@/lib/kpis';
import { canAddNote, formatNoteDate, groupNotes, noteRights, wasEdited, type NoteContext, type NoteRow } from '@/lib/notes';
import { createClient } from '@/lib/supabase/server';
import { getAuthUser } from '@/lib/supabase/session';

async function addActivity(formData: FormData) {
  'use server';
  const supabase = await createClient();
  const project = String(formData.get('project'));
  const { data: p } = await supabase.from('projects').select('organization_id').eq('id', project).single();
  if (!p) redirect('/projects');
  const { error } = await supabase.from('activities').insert({
    organization_id: p.organization_id,
    project_id: project,
    name: String(formData.get('name') ?? '').trim(),
    duration: formData.get('milestone') === 'on' ? 0 : Math.max(0, Math.min(36500, Number(formData.get('duration') ?? 1) || 0)),
    wbs_node_id: UUID_RE.test(String(formData.get('node') ?? '')) ? String(formData.get('node')) : null,
    deadline: (formData.get('milestone') === 'on' || Number(formData.get('duration')) === 0) && isoDatePart(String(formData.get('deadline') ?? '')) && /^\d{4}-\d{2}-\d{2}$/.test(String(formData.get('deadline'))) ? String(formData.get('deadline')) : null,
  });
  redirect(`/projects/${project}${error ? `?error=${encodeURIComponent(error.code ?? 'forbidden')}` : ''}`);
}

async function updateActivity(formData: FormData) {
  'use server';
  const project = String(formData.get('project'));
  if (!UUID_RE.test(project)) redirect('/projects');
  const e = parseActivityEdit(formData);
  if (!e.ok) redirect(`/projects/${project}?error=${e.error}`);
  const v = e as Extract<typeof e, { ok: true }>;
  const supabase = await createClient();
  const { data, error } = await supabase.from('activities').update({ name: v.name, duration: v.duration, wbs_node_id: v.nodeId, deadline: v.deadline })
    .eq('id', v.activityId).eq('project_id', project).select('id');
  redirect(`/projects/${project}${error ? `?error=${encodeURIComponent(error.code === '42501' ? 'forbidden' : error.code ?? 'forbidden')}` : !data?.length ? '?error=forbidden' : ''}#act-${v.activityId}`);
}

async function reportProgress(formData: FormData) {
  'use server';
  const project = String(formData.get('project'));
  if (!UUID_RE.test(project)) redirect('/projects');
  const parsed = parseProgress(formData);
  if (!parsed.ok) redirect(`/projects/${project}?error=${parsed.error}`);
  const supabase = await createClient();
  const { error } = await supabase.rpc('update_activity_progress', { p_activity: (parsed as { activityId: string }).activityId, p_percent: (parsed as { percent: number }).percent });
  const code = progressErrorCode(error);
  redirect(`/projects/${project}${code ? `?error=${code}` : ''}`);
}

async function setStart(formData: FormData) {
  'use server';
  const supabase = await createClient();
  const project = String(formData.get('project'));
  const start = String(formData.get('start') ?? '');
  const { error } = await supabase.from('project_schedules').update({ start_date: start || null }).eq('project_id', project);
  redirect(`/projects/${project}${error ? '?error=forbidden' : ''}`);
}

async function addDependency(formData: FormData) {
  'use server';
  const project = String(formData.get('project'));
  if (!UUID_RE.test(project)) redirect('/projects');
  const open = parseOpen(formData.get('open'));
  const back = (code: string) => redirect(`/projects/${project}?${new URLSearchParams({ ...(code ? { error: code } : {}), ...(open ? { open } : {}) })}${open ? `#dep-${open}` : ''}`);
  // Desde el panel de una actividad: «other» es la otra punta y «direction» dice si esa actividad es sucesora (pred) o predecesora (succ)
  const other = String(formData.get('other') ?? '');
  const dir = String(formData.get('direction') ?? '');
  const nodeId = parseNodeValue(other);
  if (nodeId && open) {
    if (dir !== 'pred' && dir !== 'succ') back('invalid_dependency');
    const t = parseDependencyForm({ get: (k: string) => k === 'predecessor' || k === 'successor' ? open : formData.get(k) });
    if (!t.ok) back(t.error);
    const tt = t as Extract<typeof t, { ok: true }>;
    const sb = await createClient();
    const [{ data: p0 }, { data: a0 }, { data: d0 }, { data: n0 }] = await Promise.all([
      sb.from('projects').select('organization_id').eq('id', project).maybeSingle(),
      sb.from('activities').select('id,name,wbs_node_id').eq('project_id', project),
      sb.from('activity_dependencies').select('id,predecessor_id,successor_id,type,lag').eq('project_id', project),
      sb.from('wbs_nodes').select('id,code,name,parent_id').eq('project_id', project),
    ]);
    if (!p0) redirect('/projects');
    const ex = expandGroup(dir as 'pred' | 'succ', open, nodeId, n0 ?? [], a0 ?? [], d0 ?? []);
    if (ex.ids.length === 0) back('group_no_candidates');
    const rowsToAdd = ex.ids.map((o) => ({
      organization_id: p0!.organization_id, project_id: project,
      predecessor_id: dir === 'pred' ? o : open, successor_id: dir === 'pred' ? open : o, type: tt.type, lag: tt.lag,
    }));
    const ins = await sb.from('activity_dependencies').insert(rowsToAdd);
    const params = new URLSearchParams({ open, ...(ins.error ? { error: ins.error.message.includes('dependency_cycle') ? 'dependency_cycle' : ins.error.code === '42501' ? 'forbidden' : ins.error.code === '23505' ? 'duplicate_dependency' : 'invalid_dependency' } : { grouped: String(ex.ids.length), skipped: String(ex.skipped) }) });
    redirect(`/projects/${project}?${params}#dep-${open}`);
  }
  const d = parseDependencyForm(open && other ? {
    get: (k: string) => k === 'predecessor' ? (dir === 'succ' ? open : other) : k === 'successor' ? (dir === 'succ' ? other : open) : formData.get(k),
  } : formData);
  if (!d.ok) back(d.error);
  const dd = d as Extract<typeof d, { ok: true }>;
  const supabase = await createClient();
  const { data: p } = await supabase.from('projects').select('organization_id').eq('id', project).single();
  if (!p) redirect('/projects');
  const { error } = await supabase.from('activity_dependencies').insert({
    organization_id: p.organization_id, project_id: project,
    predecessor_id: dd.predecessorId, successor_id: dd.successorId, type: dd.type, lag: dd.lag,
  });
  back(!error ? '' : error.message.includes('dependency_cycle') ? 'dependency_cycle' : error.code === '42501' ? 'forbidden' : error.code === '23505' ? 'duplicate_dependency' : 'invalid_dependency');
}

async function updateDependency(formData: FormData) {
  'use server';
  const project = String(formData.get('project'));
  if (!UUID_RE.test(project)) redirect('/projects');
  const open = parseOpen(formData.get('open'));
  const back = (code: string) => redirect(`/projects/${project}?${new URLSearchParams({ ...(code ? { error: code } : {}), ...(open ? { open } : {}) })}${open ? `#dep-${open}` : ''}`);
  const u = parseDependencyUpdate(formData);
  if (!u.ok) back(u.error);
  const uu = u as Extract<typeof u, { ok: true }>;
  const supabase = await createClient();
  const { data, error } = await supabase.from('activity_dependencies').update({ type: uu.type, lag: uu.lag }).eq('id', uu.id).eq('project_id', project).select('id');
  back(error ? 'invalid_dependency' : !data?.length ? 'forbidden' : '');
}

async function assignResource(formData: FormData) {
  'use server';
  const project = String(formData.get('project'));
  if (!UUID_RE.test(project)) redirect('/projects');
  const a = parseAssignForm(formData);
  if (!a.ok) redirect(`/projects/${project}?error=${a.error}`);
  const v = a as Extract<typeof a, { ok: true }>;
  const supabase = await createClient();
  const { data: p } = await supabase.from('projects').select('organization_id').eq('id', project).maybeSingle();
  if (!p) redirect('/projects');
  const { error } = await supabase.from('activity_resources').insert({
    organization_id: p.organization_id, project_id: project, activity_id: v.activityId, resource_id: v.resourceId, allocation_percent: v.percent,
  });
  const code = resourceErrorCode(error, 'assignment');
  redirect(`/projects/${project}${code ? `?error=${code}` : ''}`);
}

async function unassignResource(formData: FormData) {
  'use server';
  const project = String(formData.get('project'));
  const id = String(formData.get('id'));
  if (!UUID_RE.test(project) || !UUID_RE.test(id)) redirect('/projects');
  const supabase = await createClient();
  const { data, error } = await supabase.from('activity_resources').delete().eq('id', id).eq('project_id', project).select('id');
  redirect(`/projects/${project}${error || !data?.length ? '?error=forbidden' : ''}`);
}

async function removeDependency(formData: FormData) {
  'use server';
  const project = String(formData.get('project'));
  const id = String(formData.get('id'));
  if (!UUID_RE.test(project) || !UUID_RE.test(id)) redirect('/projects');
  const supabase = await createClient();
  const { data, error } = await supabase.from('activity_dependencies').delete().eq('id', id).eq('project_id', project).select('id');
  // RLS no da error cuando no deja borrar: simplemente no afecta filas.
  const open = parseOpen(formData.get('open'));
  redirect(`/projects/${project}?${new URLSearchParams({ ...(error || !data?.length ? { error: 'forbidden' } : {}), ...(open ? { open } : {}) })}${open ? `#dep-${open}` : ''}`);
}

export default async function ProjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; open?: string; grouped?: string; skipped?: string; notes?: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const sp = await searchParams;
  const supabase = await createClient();
  // Todas las consultas independientes salen a la vez (la base responde con RLS; si no hay proyecto, notFound).
  const [{ data: project }, { data: sched }, { data: acts }, { data: deps }, { data: nodes }, { data: calDays }, { data: lastBase },
    { data: canEditData }, { data: userData }, { data: assigns }, { data: resList }, { data: canAssignData }, { data: canWriteNotes }, { data: noteRows }, { data: riskRows }] = await Promise.all([
    supabase.from('projects').select('id,organization_id,code,name,status,progress_percent').eq('id', id).maybeSingle(),
    supabase.from('project_schedules').select('start_date,schedule_version,computed_version,computed_start,computed_finish,working_weekdays').eq('project_id', id).maybeSingle(),
    supabase.from('activities').select('id,name,duration,early_start,early_finish,total_float,is_critical,wbs_node_id,status,percent_complete,assignee_id,deadline').eq('project_id', id).order('sort_order').order('created_at'),
    supabase.from('activity_dependencies').select('id,predecessor_id,successor_id,type,lag').eq('project_id', id).order('created_at'),
    supabase.from('wbs_nodes').select('id,code,name,parent_id').eq('project_id', id),
    supabase.from('project_calendar_days').select('day,kind').eq('project_id', id),
    supabase.from('baselines').select('id,version,name').eq('project_id', id).order('version', { ascending: false }).limit(1).maybeSingle(),
    supabase.rpc('can_edit_schedule', { p_project: id }),
    getAuthUser(supabase).then((r) => r),
    supabase.from('activity_resources').select('id,activity_id,resource_id,allocation_percent').eq('project_id', id).order('created_at'),
    supabase.from('resources').select('id,name,daily_hours,active').order('name'),
    // Asignar recursos: quien edita el cronograma o cualquier miembro interno del proyecto con rol de escritura (la BD decide de verdad)
    supabase.rpc('can_assign_resources', { p_project: id }),
    supabase.rpc('can_write_notes', { p_project: id }),
    supabase.from('activity_notes').select('id,activity_id,author_id,body,created_at,updated_at').eq('project_id', id).order('created_at').limit(5000),
    supabase.from('project_risks').select('project_id,status,score,due_date').eq('project_id', id).in('status', ['open', 'mitigating']).limit(2000),
  ]);
  if (!project) notFound();
  const me = userData.user?.id ?? null;
  const nameOf = new Map((acts ?? []).map((a) => [a.id, a.name]));
  const canAssign = canAssignData === true;
  const resName = new Map((resList ?? []).map((r) => [r.id, r.name]));
  const range = loadRange((acts ?? []).map((a) => a.early_start), (acts ?? []).map((a) => a.early_finish));
  const assignedIds = [...new Set((assigns ?? []).map((x) => x.resource_id))];
  // Segunda ronda, también en paralelo: actividades de la línea base y carga de recursos
  const authorIds = [...new Set((noteRows ?? []).map((n) => n.author_id).filter((x): x is string => !!x))];
  const [{ data: baseActs }, loadRes, { data: profs }] = await Promise.all([
    lastBase ? supabase.from('baseline_activities').select('activity_id,start_date,finish_date,duration').eq('baseline_id', lastBase.id) : Promise.resolve({ data: null }),
    range && assignedIds.length > 0 ? supabase.rpc('resource_load', { p_org: project.organization_id, p_from: range.from, p_to: range.to }) : Promise.resolve(null),
    authorIds.length ? supabase.from('profiles').select('id,display_name').in('id', authorIds) : Promise.resolve({ data: [] as { id: string; display_name: string }[] }),
  ]);
  const authorName = new Map((profs ?? []).map((p) => [p.id, p.display_name]));
  const notesBy = groupNotes((noteRows ?? []) as NoteRow[]);
  const nctx: NoteContext = { me, canWrite: canWriteNotes === true, canModerate: canEditData === true, writable: !['closed', 'cancelled'].includes(project.status) };
  const tz = process.env.APP_TIMEZONE || 'America/La_Paz';
  const overloads = loadRes && !loadRes.error ? overloadedAmong((loadRes.data ?? []) as LoadRow[], assignedIds) : [];
  // Avance planificado a hoy: fechas de la última línea base (si existe; lo no incluido usa el cronograma actual)
  const today = todayIso(process.env.APP_TIMEZONE || 'America/La_Paz');
  const isWorking = makeCalendar(sched?.working_weekdays ?? [1, 2, 3, 4, 5], calDays ?? []);
  const baseOf = new Map((baseActs ?? []).map((b) => [b.activity_id, b]));
  const rows = (acts ?? []).map((a) => {
    const b = baseOf.get(a.id);
    const plan = b ? { start: b.start_date as string | null, finish: b.finish_date as string | null, duration: Number(b.duration) } : { start: a.early_start as string | null, finish: a.early_finish as string | null, duration: Number(a.duration) };
    return { ...a, planned: plannedPercent(plan, today, isWorking), actual: Number(a.percent_complete ?? 0), weight: Number(a.duration), done: a.status === 'done' };
  });
  const attention = rows.filter((r) => r.duration === 0 && needsAttention(deadlineState(r.early_start, r.deadline, r.actual, today)));
  const summarize = (xs: typeof rows) => {
    const planned = weightedAverage(xs.map((x) => ({ value: x.planned, weight: x.weight })));
    const actual = weightedAverage(xs.map((x) => ({ value: x.actual, weight: x.weight })));
    return { planned, actual, dev: deviation(planned, actual), done: xs.filter((x) => x.done).length };
  };
  const total = summarize(rows);
  const groups = buildOutline(rows, nodes ?? []);
  const sortedNodes = [...(nodes ?? [])].sort((a, b) => compareCodes(a.code, b.code));
  const parentOf = new Map((nodes ?? []).map((n) => [n.id as string, (n.parent_id ?? null) as string | null]));
  const ancestorsOf = (id: string | null): string[] => { const out: string[] = []; let cur = id ? parentOf.get(id) ?? null : null; while (cur && out.length < 50) { out.push(cur); cur = parentOf.get(cur) ?? null; } return out; };
  const riskC = riskCountsByProject(riskRows ?? [], today).get(id);
  const stale = sched && sched.computed_version !== sched.schedule_version;
  return (
    <main>
      <ProjectNav id={id} code={project.code} name={project.name} current="schedule" asHeading />
      {attention.length > 0 && <p className="err" role="status">Hitos con fecha límite en riesgo: {attention.map((r) => `${r.name} (límite ${formatDay(r.deadline)})`).join('; ')}. <Link href={`/projects/${id}/milestones`}>Ver hitos</Link></p>}
      {/^\d{1,4}$/.test(sp.grouped ?? '') && <p className="okmsg" role="status">Se crearon {sp.grouped} dependencia(s) desde/hacia el grupo{/^\d{1,4}$/.test(sp.skipped ?? '') && Number(sp.skipped) > 0 ? `; se omitieron ${sp.skipped} (ya relacionadas o con ciclo)` : ''}. Recalcula el cronograma.</p>}
      {sp.error && <p className="err" role="alert">{messageFor(sp.error === '42501' ? 'forbidden' : sp.error)}</p>}
      <ProgressPulse actual={Number(project.progress_percent ?? 0)} planned={total.planned} devLabel={total.dev.label} devClass={total.dev.cls}
        stats={[
          { label: 'Actividades terminadas', value: `${total.done} de ${rows.length}` },
          { label: 'Hitos con fecha en riesgo', value: String(attention.length), tone: attention.length > 0 ? 'danger' : 'ok' },
          ...(riskC ? [{ label: 'Riesgos de nivel alto', value: String(riskC.high), tone: (riskC.high > 0 ? 'danger' : riskC.overdue > 0 ? 'warn' : 'ok') as 'danger' | 'warn' | 'ok', hint: `${riskC.active} ${riskC.active === 1 ? 'activo' : 'activos'}${riskC.overdue > 0 ? ` · ${riskC.overdue} con fecha vencida` : ''}` }] : []),
          { label: 'Plan', value: sched?.computed_start ? formatRange(sched.computed_start, sched.computed_finish) : 'Sin calcular', hint: stale ? 'Desactualizado: recalcula' : undefined, tone: stale ? 'warn' : undefined, wide: true },
        ]}
        footer={<p className="hint pulse-foot">Ponderado por duración. El planificado usa los días hábiles del calendario del proyecto, {lastBase ? `sobre las fechas de la línea base v${lastBase.version}${lastBase.name ? ` «${lastBase.name}»` : ''}` : 'sobre el cronograma actual (aún no hay línea base)'}. Hoy: {formatDay(today)}.</p>} />
      <div className="toolbar">
        <form action={setStart}>
          <input type="hidden" name="project" value={id} />
          <div><label htmlFor="start">Fecha de inicio</label><input id="start" type="date" name="start" defaultValue={sched?.start_date ?? ''} /></div>
          <button className="secondary">Guardar fecha</button>
        </form>
        <div className="grow" />
        <RecalcButton projectId={id} />
        <a className="linkbtn" href={`/api/projects/${id}/export`} download>Exportar CSV</a>
      </div>
      {canEditData === true && (
        <details className="panel">
          <summary>Agregar actividad</summary>
          <div className="panel-body">
            <form action={addActivity}>
              <input type="hidden" name="project" value={id} />
              <label htmlFor="name">Nombre</label><input id="name" name="name" required maxLength={200} />
              <label htmlFor="duration">Duración (días hábiles)</label><input id="duration" name="duration" type="number" min={0} max={36500} defaultValue={1} />
              <label className="check"><input type="checkbox" name="milestone" /> Es hito (duración 0)</label>
              <label htmlFor="deadline">Fecha límite del hito (opcional, solo hitos)</label><input id="deadline" name="deadline" type="date" />
              <label htmlFor="node">Grupo de la WBS (opcional)</label>
              <select id="node" name="node" defaultValue=""><option value="">(ninguno)</option>
                {sortedNodes.map((n) => <option key={n.id} value={n.id}>{n.code} {n.name}</option>)}</select>
              <button>Agregar actividad</button>
            </form>
          </div>
        </details>
      )}
      <div className="card flush">
        <CollapsibleRows projectId={id} keys={groups.map((g) => g.key)}>
        <table className="acts"><thead><tr><th>Actividad</th><th className="num">Días</th><th>Inicio</th><th>Fin</th><th className="num">Holgura</th><th className="num">Plan.</th><th className="num">Ejec.</th><th>Avance</th></tr></thead>
          {groups.map((g) => { const t = summarize(g.all); const anc = ancestorsOf(g.nodeId); return (
            <tbody key={g.key}>
              <tr className="grp" data-anc={anc.join(' ')}><th colSpan={5} scope="colgroup" style={{ paddingLeft: `${0.5 + g.depth * 1.25}rem` }}><button type="button" className="gtoggle" data-toggle={g.key} aria-expanded="true" aria-label={`Plegar o desplegar ${g.name}`} />{g.code ? `${g.code} · ` : ''}{g.name} <span className="hint">({g.all.length} actividad{g.all.length === 1 ? '' : 'es'}, {t.done} terminada{t.done === 1 ? '' : 's'})</span></th>
                <th className="num">{t.planned === null ? '—' : `${t.planned} %`}</th><th className="num">{t.actual === null ? '—' : `${t.actual} %`}</th><th><span className={`badge ${t.dev.cls}`}>{t.dev.label}</span></th></tr>
              {g.items.map((a) => (
                <tr key={a.id} id={`act-${a.id}`} data-anc={[g.key, ...anc].join(' ')} className={a.done ? 'done' : undefined}><td className={a.is_critical ? 'crit' : undefined} style={{ paddingLeft: `${0.5 + (g.depth + 1) * 1.25}rem` }}>{a.done && <span className="donemark">✓ </span>}{a.name}{a.done && <span className="sr-only"> (terminada)</span>}
                  <ActivityNotes projectId={id} activityId={a.id} activityName={a.name} canAdd={canAddNote(nctx)} open={sp.notes === a.id}
                    actions={{ add: addNote, edit: editNote, remove: deleteNote }}
                    notes={(notesBy.get(a.id) ?? []).map((n) => ({
                      id: n.id, authorId: n.author_id, author: n.author_id ? (authorName.get(n.author_id) ?? 'Sin nombre') : 'Persona eliminada', body: n.body,
                      when: formatNoteDate(n.created_at, tz), edited: wasEdited(n.created_at, n.updated_at), ...noteRights(n.author_id, nctx),
                    }))} />
                  {canEditData === true && (
                    <details className="actedit"><summary>Editar</summary>
                      <form action={updateActivity}>
                        <input type="hidden" name="project" value={id} /><input type="hidden" name="activity" value={a.id} />
                        <label htmlFor={`en-${a.id}`}>Nombre</label><input id={`en-${a.id}`} name="name" defaultValue={a.name} required maxLength={200} />
                        <label htmlFor={`ed-${a.id}`}>Duración (días hábiles)</label><input id={`ed-${a.id}`} name="duration" type="number" min={0} max={36500} step={1} defaultValue={a.duration} />
                        <label className="check"><input type="checkbox" name="milestone" defaultChecked={a.duration === 0} /> Es hito (duración 0; ignora la duración escrita)</label>
                        <label htmlFor={`el-${a.id}`}>Fecha límite del hito (opcional)</label><input id={`el-${a.id}`} name="deadline" type="date" defaultValue={a.deadline ?? ''} />
                        <p className="hint">Solo aplica a hitos; no mueve el cronograma, avisa si el hito queda fuera de plazo.</p>
                        <label htmlFor={`ew-${a.id}`}>Grupo de la WBS</label>
                        <select id={`ew-${a.id}`} name="node" defaultValue={a.wbs_node_id ?? ''}><option value="">(ninguno)</option>
                          {sortedNodes.map((n) => <option key={n.id} value={n.id}>{n.code} {n.name}</option>)}</select>
                        <button className="secondary">Guardar cambios</button>
                      </form>
                    </details>
                  )}</td><td className="num" data-l="Días">{a.duration}</td>
                  <td data-l="Inicio">{formatDay(a.early_start)}</td><td data-l="Fin">{formatDay(a.early_finish)}</td><td className="num" data-l="Holgura">{a.total_float ?? '—'}</td>
                  <td className="num" data-l="Plan.">{a.planned === null ? '—' : `${a.planned} %`}</td><td className="num" data-l="Ejec.">{a.actual} %</td>
                  <td className="avance">
                    <span className="mbar" aria-hidden="true"><i style={{ width: `${Math.min(100, Math.max(0, Number(a.percent_complete ?? 0)))}%` }} /></span>
                    <span className="avance-txt">{a.percent_complete ?? 0} % · {STATUS_LABEL[a.status as string] ?? a.status}</span>
                    {canReportProgress({ canEditSchedule: canEditData === true, userId: me, assigneeId: a.assignee_id }) && (
                      <form action={reportProgress} className="row" style={{ flexWrap: 'nowrap' }}>
                        <input type="hidden" name="project" value={id} /><input type="hidden" name="activity" value={a.id} />
                        {a.duration === 0 ? (
                          <select name="percent" defaultValue={String(a.percent_complete ?? 0)} aria-label={`Estado del hito ${a.name}`}>
                            <option value="0">Pendiente</option><option value="100">Cumplido</option>
                          </select>
                        ) : (
                          <input name="percent" type="number" min={0} max={100} step={1} defaultValue={a.percent_complete ?? 0} aria-label={`Avance de ${a.name} (%)`} style={{ width: '5rem' }} />
                        )}
                        <button className="secondary" style={{ marginTop: 0 }}>Guardar</button>
                      </form>
                    )}
                  </td></tr>
              ))}
            </tbody>); })}
        </table>
        </CollapsibleRows>
        {(acts ?? []).length === 0 && <p className="empty">Aún no hay actividades. Usa «Agregar actividad» o importa un CSV.</p>}
      </div>
      <details className="panel"><summary>Recursos asignados{(assigns ?? []).length > 0 ? ` (${(assigns ?? []).length})` : ''}{overloads.length > 0 ? ' · con sobreasignación' : ''}</summary><div className="panel-body">
        {canAssign && canEditData !== true && <p style={{ color: 'var(--muted)' }}>Como miembro del proyecto puedes asignar recursos a cualquier actividad; no modifica el cronograma.</p>}
        {overloads.length > 0 && (
          <p role="status" className="err">
            Sobreasignación (suma todos los proyectos): {overloads.map((o) => `${resName.get(o.resourceId) ?? '—'} en ${o.weeks.length} semana(s), desde el ${shortDate(o.weeks[0])}`).join('; ')}.{' '}
            <Link href={`/resources/load?from=${overloads.map((o) => o.weeks[0]).sort()[0]}`}>Ver carga semanal</Link>
          </p>
        )}
        {(assigns ?? []).length === 0 ? <p>Sin recursos asignados.</p> : (
          <table><thead><tr><th>Actividad</th><th>Recurso</th><th>Dedicación</th>{canAssign && <th></th>}</tr></thead>
            <tbody>{(assigns ?? []).map((x) => (
              <tr key={x.id}><td>{nameOf.get(x.activity_id)}</td><td>{resName.get(x.resource_id) ?? '—'}</td><td>{x.allocation_percent} %</td>
                {canAssign && (
                  <td><form action={unassignResource}><input type="hidden" name="project" value={id} /><input type="hidden" name="id" value={x.id} />
                    <button className="secondary" style={{ marginTop: 0 }}>Quitar</button></form></td>
                )}</tr>
            ))}</tbody></table>
        )}
        {canAssign && (acts ?? []).length > 0 && (resList ?? []).some((r) => r.active) && (
          <form action={assignResource}>
            <input type="hidden" name="project" value={id} />
            <label htmlFor="as-activity">Actividad</label>
            <select id="as-activity" name="activity" required>{(acts ?? []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
            <label htmlFor="as-resource">Recurso</label>
            <select id="as-resource" name="resource" required>{(resList ?? []).filter((r) => r.active).map((r) => <option key={r.id} value={r.id}>{r.name} ({formatHours(Number(r.daily_hours))}/día)</option>)}</select>
            <label htmlFor="as-percent">Dedicación (% de su jornada, 1 a 100)</label>
            <input id="as-percent" name="percent" type="number" min={1} max={100} step={1} defaultValue={100} required />
            <button>Asignar recurso</button>
          </form>
        )}
        {canAssign && (resList ?? []).filter((r) => r.active).length === 0 && <p style={{ color: 'var(--muted)' }}>No hay recursos activos. <Link href="/resources">Crear recursos</Link></p>}
      </div></details>
      <details className="panel" open={!!sp.open}><summary>Dependencias</summary><div className="panel-body">
        <p style={{ color: 'var(--muted)' }}>
          Abre una actividad para ver sus predecesoras y sucesoras, cambiar su tipo o desfase y agregar más. La lista solo ofrece actividades que no crean un ciclo.
          Tras cambiar dependencias, recalcula el cronograma.
        </p>
        {(acts ?? []).length === 0 ? <p>Sin actividades.</p> : (acts ?? []).map((a, i) => {
          const preds = (deps ?? []).filter((d) => d.successor_id === a.id);
          const succs = (deps ?? []).filter((d) => d.predecessor_id === a.id);
          const label = (id: string) => { const k = (acts ?? []).findIndex((x) => x.id === id); return k < 0 ? '—' : actLabel(k, nameOf.get(id) ?? ''); };
          const row = (d: (typeof preds)[number], shown: string) => (
            <li key={d.id} style={{ marginBottom: 6 }}>
              <span>{shown}</span>{' '}
              {canEditData === true && <form action={updateDependency} style={{ display: 'inline-flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                <input type="hidden" name="project" value={id} /><input type="hidden" name="id" value={d.id} /><input type="hidden" name="open" value={a.id} />
                <select name="type" defaultValue={d.type} aria-label="Tipo">{(Object.keys(DEP_TYPE_LABEL) as (keyof typeof DEP_TYPE_LABEL)[]).map((t) => <option key={t} value={t}>{DEP_TYPE_LABEL[t]}</option>)}</select>
                <input name="lag" type="number" min={-36500} max={36500} defaultValue={d.lag} aria-label="Desfase en días hábiles" style={{ width: 80 }} />
                <button className="secondary" style={{ marginTop: 0 }}>Guardar</button>
              </form>}
              {canEditData !== true && <span> · {depLabel(d.type, d.lag)}</span>}
              {canEditData === true && (
                <form action={removeDependency} style={{ display: 'inline' }}>
                  <input type="hidden" name="project" value={id} /><input type="hidden" name="id" value={d.id} /><input type="hidden" name="open" value={a.id} />
                  <button className="secondary" style={{ marginTop: 0 }}>Quitar</button>
                </form>
              )}
            </li>
          );
          const gchoices = (dir: 'pred' | 'succ') => groupChoices(dir, a.id, nodes ?? [], acts ?? [], deps ?? [], compareCodes);
          const addForm = (dir: 'pred' | 'succ', options: { id: string; name: string }[]) => options.length === 0 && gchoices(dir).length === 0 ? <p style={{ color: 'var(--muted)' }}>No hay actividades disponibles (todas ya están relacionadas o crearían un ciclo).</p> : (
            <form action={addDependency} style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              <input type="hidden" name="project" value={id} /><input type="hidden" name="open" value={a.id} /><input type="hidden" name="direction" value={dir === 'pred' ? 'pred' : 'succ'} />
              <select name="other" required aria-label={dir === 'pred' ? 'Nueva predecesora' : 'Nueva sucesora'}>
                {options.map((o) => <option key={o.id} value={o.id}>{label(o.id)}</option>)}
                {gchoices(dir).length > 0 && <optgroup label="Grupos de la WBS (todas sus actividades)">
                  {gchoices(dir).map((g) => <option key={g.node.id} value={`node:${g.node.id}`}>Grupo {g.node.code} · {g.node.name} ({g.ids.length})</option>)}
                </optgroup>}
              </select>
              <select name="type" defaultValue="FS" aria-label="Tipo">{(Object.keys(DEP_TYPE_LABEL) as (keyof typeof DEP_TYPE_LABEL)[]).map((t) => <option key={t} value={t}>{DEP_TYPE_LABEL[t]}</option>)}</select>
              <input name="lag" type="number" min={-36500} max={36500} defaultValue={0} aria-label="Desfase en días hábiles" style={{ width: 80 }} />
              <button style={{ marginTop: 0 }}>{dir === 'pred' ? 'Agregar predecesora' : 'Agregar sucesora'}</button>
            </form>
          );
          return (
            <details key={a.id} id={`dep-${a.id}`} open={sp.open === a.id} style={{ borderTop: '1px solid var(--line)', padding: '6px 0' }}>
              <summary>{actLabel(i, a.name)} — {preds.length} predecesora(s), {succs.length} sucesora(s)</summary>
              <h3>Predecesoras</h3>
              {preds.length === 0 ? <p>Ninguna.</p> : <ul>{preds.map((d) => row(d, label(d.predecessor_id)))}</ul>}
              {canEditData === true && addForm('pred', predecessorCandidates(acts ?? [], deps ?? [], a.id))}
              <h3>Sucesoras</h3>
              {succs.length === 0 ? <p>Ninguna.</p> : <ul>{succs.map((d) => row(d, label(d.successor_id)))}</ul>}
              {canEditData === true && addForm('succ', successorCandidates(acts ?? [], deps ?? [], a.id))}
            </details>
          );
        })}
      </div></details>
      <details className="panel"><summary>Importar actividades desde CSV</summary><div className="panel-body"><ImportCsv projectId={id} /></div></details>
    </main>
  );
}
