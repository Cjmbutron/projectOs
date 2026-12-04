import { notFound } from 'next/navigation';
import { GanttChart } from '@/components/GanttChart';
import { GanttEditor } from '@/components/GanttEditor';
import { formatDay, formatRange } from '@/lib/dates';
import { UUID_RE } from '@/lib/http';
import { layoutGantt, type DepType } from '@/lib/gantt/layout';
import { createClient } from '@/lib/supabase/server';
import { ProjectNav } from '@/components/ProjectNav';

export default async function GanttPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const supabase = await createClient();
  // Todo sale a la vez; si el proyecto no existe o no se ve, notFound (la RLS devuelve vacío).
  const [{ data: project }, { data: sched }, { data: acts }, { data: deps }, { data: calDays }, { data: canEdit }] = await Promise.all([
    supabase.from('projects').select('id,code,name').eq('id', id).maybeSingle(),
    supabase.from('project_schedules').select('schedule_version,computed_version,computed_start,computed_finish,working_weekdays').eq('project_id', id).maybeSingle(),
    supabase.from('activities').select('id,name,duration,early_start,early_finish,is_critical,percent_complete').eq('project_id', id).order('sort_order').order('created_at'),
    supabase.from('activity_dependencies').select('predecessor_id,successor_id,type').eq('project_id', id),
    supabase.from('project_calendar_days').select('day,kind').eq('project_id', id),
    supabase.rpc('can_edit_schedule', { p_project: id }),
  ]);
  if (!project) notFound();
  const calendar = {
    weekdays: (sched?.working_weekdays as number[] | null) ?? [1, 2, 3, 4, 5],
    holidays: (calDays ?? []).filter((d) => d.kind === 'holiday').map((d) => d.day as string),
    extraWorking: (calDays ?? []).filter((d) => d.kind === 'working').map((d) => d.day as string),
  };
  const layout = layoutGantt(
    (acts ?? []).map((a) => ({ id: a.id, name: a.name, start: a.early_start, finish: a.early_finish, duration: a.duration, critical: a.is_critical === true, percent: Number(a.percent_complete ?? 0) })),
    (deps ?? []).map((d) => ({ predecessorId: d.predecessor_id, successorId: d.successor_id, type: d.type as DepType })),
  );
  const stale = sched && sched.computed_version !== sched.schedule_version;
  return (
    <main style={{ maxWidth: 'none' }}>
      <ProjectNav id={id} code={project.code} name={project.name} current="gantt" />
      <h1>Gantt</h1>
      {stale && <p className="err" role="status">El cronograma cambió desde el último cálculo: las fechas pueden estar desactualizadas. Recalcula desde el proyecto.</p>}
      {layout.bars.length === 0 ? (
        <p>{(acts ?? []).length === 0 ? 'Aún no hay actividades.' : 'Aún no hay fechas calculadas. Define la fecha de inicio y recalcula el cronograma.'}</p>
      ) : (
        <>
          <p className="legend">
            <span><i style={{ background: 'var(--accent)' }} />Actividad</span>
            <span><i style={{ background: 'var(--danger)' }} />Ruta crítica</span>
            <span><i style={{ background: 'var(--ok)' }} />Terminada</span>
            <span><i style={{ background: 'rgba(255,255,255,.55)' }} />Avance (franja inferior)</span>
            <span>◆ Hito</span>
            {sched?.computed_start && <span>Plan: {formatRange(sched.computed_start, sched.computed_finish)}</span>}
          </p>
          {canEdit === true ? (
            <>
              <p style={{ color: 'var(--muted)', fontSize: '.9rem' }}>
                Arrastra una barra para fijar «no empezar antes de» (solo puede retrasar; las dependencias mandan) o su borde derecho para cambiar la duración.
                Con teclado: enfoca la barra, flechas = mover, Mayús + flechas = duración, Enter guarda, Escape cancela.
              </p>
              <GanttEditor layout={layout} projectId={id} calendar={calendar} />
            </>
          ) : <GanttChart layout={layout} />}
          {layout.unscheduled.length > 0 && <p>{layout.unscheduled.length} actividad(es) sin fechas no se dibujan: recalcula el cronograma.</p>}
          <h2>Tabla</h2>
          <div className="card">
            <table><thead><tr><th>Actividad</th><th>Inicio</th><th>Fin</th><th>Días</th><th>Crítica</th></tr></thead>
              <tbody>{(acts ?? []).map((a) => (
                <tr key={a.id}><td>{a.name}</td><td>{formatDay(a.early_start)}</td><td>{formatDay(a.early_finish)}</td><td>{a.duration}</td><td>{a.is_critical ? 'Sí' : 'No'}</td></tr>
              ))}</tbody></table>
          </div>
        </>
      )}
    </main>
  );
}
