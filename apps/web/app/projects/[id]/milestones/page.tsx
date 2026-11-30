import Link from 'next/link';
import { notFound } from 'next/navigation';
import { formatDay, todayIso } from '@/lib/dates';
import { UUID_RE } from '@/lib/http';
import { formatShift, MILESTONE_LABEL, milestoneState, workingDaysBetween } from '@/lib/milestones';
import { makeCalendar } from '@/lib/planned';
import { createClient } from '@/lib/supabase/server';

export default async function MilestonesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const supabase = await createClient();
  const { data: project } = await supabase.from('projects').select('id,code,name').eq('id', id).maybeSingle();
  if (!project) notFound();
  const [{ data: acts }, { data: sched }, { data: days }, { data: base }] = await Promise.all([
    supabase.from('activities').select('id,name,early_start,percent_complete,wbs_node_id').eq('project_id', id).eq('duration', 0).order('early_start', { ascending: true, nullsFirst: false }),
    supabase.from('project_schedules').select('working_weekdays').eq('project_id', id).maybeSingle(),
    supabase.from('project_calendar_days').select('day,kind').eq('project_id', id),
    supabase.from('baselines').select('id,version,name').eq('project_id', id).order('version', { ascending: false }).limit(1).maybeSingle(),
  ]);
  const { data: baseActs } = base ? await supabase.from('baseline_activities').select('activity_id,start_date').eq('baseline_id', base.id) : { data: null };
  const baseDate = new Map((baseActs ?? []).map((b) => [b.activity_id, b.start_date as string]));
  const today = todayIso(process.env.APP_TIMEZONE || 'America/La_Paz');
  const isWorking = makeCalendar(sched?.working_weekdays ?? [1, 2, 3, 4, 5], days ?? []);
  const rows = (acts ?? []).map((a) => {
    const pct = Number(a.percent_complete ?? 0);
    const b = baseDate.get(a.id) ?? null;
    return { ...a, pct, state: milestoneState(a.early_start, pct, today), base: b, shift: b && a.early_start ? workingDaysBetween(b, a.early_start, isWorking) : null };
  });
  const count = (s: string) => rows.filter((r) => r.state === s).length;
  return (
    <main>
      <p><Link href={`/projects/${id}`}>← {project.code} · {project.name}</Link></p>
      <h1>Hitos</h1>
      <p className="hint">Un hito es una actividad de duración 0 (se crea o edita con la casilla «Es hito»). Hoy: {formatDay(today)}. {base ? `Comparado con la línea base v${base.version}${base.name ? ` «${base.name}»` : ''}.` : 'Aún no hay línea base: crea una para medir el corrimiento.'}</p>
      <div className="kpis">
        <div className="kpi"><span>Total</span><strong>{rows.length}</strong></div>
        <div className="kpi"><span>Cumplidos</span><strong>{count('done')}</strong></div>
        <div className="kpi"><span>Pendientes</span><strong>{count('pending')}</strong></div>
        <div className="kpi"><span>Atrasados</span><strong>{count('late')}</strong></div>
      </div>
      <div className="card">
        {rows.length === 0 ? <p>Este proyecto no tiene hitos. Crea una actividad con la casilla «Es hito».</p> : (
          <table><thead><tr><th>Hito</th><th>Fecha actual</th><th>Fecha en la línea base</th><th>Corrimiento</th><th>Estado</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id} className={r.state === 'done' ? 'done' : undefined}>
                <td><Link href={`/projects/${id}#act-${r.id}`}>{r.name}</Link></td>
                <td>{formatDay(r.early_start)}</td><td>{r.base ? formatDay(r.base) : '—'}</td>
                <td className={r.shift && r.shift > 0 ? 'crit' : undefined}>{formatShift(r.shift)}</td>
                <td><span className={`badge ${MILESTONE_LABEL[r.state].cls}`}>{MILESTONE_LABEL[r.state].text}</span></td>
              </tr>
            ))}</tbody></table>
        )}
        <p className="hint">Corrimiento en días hábiles del calendario del proyecto: positivo = más tarde que la línea base.</p>
      </div>
    </main>
  );
}
