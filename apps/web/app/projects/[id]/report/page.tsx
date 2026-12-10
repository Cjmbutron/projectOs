import { notFound } from 'next/navigation';
import { ReportView, type ReportRisk } from '@/components/ReportView';
import { PrintButton } from '@/components/PrintButton';
import { ProjectNav } from '@/components/ProjectNav';
import { buildOutline } from '@/lib/activity-groups';

import { todayIso } from '@/lib/dates';
import { UUID_RE } from '@/lib/http';

import { deviation, makeCalendar, plannedPercent, weightedAverage } from '@/lib/planned';


import { isActive, sortRisks } from '@/lib/risks';
import { createClient } from '@/lib/supabase/server';

const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const supabase = await createClient();
  const [{ data: project }, { data: sched }, { data: acts }, { data: nodes }, { data: calDays }, { data: lastBase }, { data: assigns }, { data: resList }, { data: riskRows }] = await Promise.all([
    supabase.from('projects').select('id,code,name,status').eq('id', id).maybeSingle(),
    supabase.from('project_schedules').select('start_date,computed_start,computed_finish,working_weekdays').eq('project_id', id).maybeSingle(),
    supabase.from('activities').select('id,name,duration,early_start,early_finish,is_critical,wbs_node_id,status,percent_complete,assignee_id,deadline').eq('project_id', id).order('sort_order').order('created_at'),
    supabase.from('wbs_nodes').select('id,code,name,parent_id').eq('project_id', id),
    supabase.from('project_calendar_days').select('day,kind').eq('project_id', id),
    supabase.from('baselines').select('id,version,name').eq('project_id', id).order('version', { ascending: false }).limit(1).maybeSingle(),
    supabase.from('activity_resources').select('activity_id,resource_id').eq('project_id', id),
    supabase.from('resources').select('id,name'),
    supabase.from('project_risks').select('number,title,probability,impact,score,status,owner_id,due_date').eq('project_id', id),
  ]);
  if (!project) notFound();
  const riskOwners = (riskRows ?? []).map((r) => r.owner_id).filter((x): x is string => !!x);
  const assigneeIds = [...new Set([...(acts ?? []).map((a) => a.assignee_id).filter((x): x is string => !!x), ...riskOwners])];
  const [{ data: baseActs }, { data: profs }] = await Promise.all([
    lastBase ? supabase.from('baseline_activities').select('activity_id,start_date,finish_date,duration').eq('baseline_id', lastBase.id) : Promise.resolve({ data: null }),
    assigneeIds.length ? supabase.from('profiles').select('id,display_name').in('id', assigneeIds) : Promise.resolve({ data: [] as { id: string; display_name: string }[] }),
  ]);
  const today = todayIso(process.env.APP_TIMEZONE || 'America/La_Paz');
  const isWorking = makeCalendar(sched?.working_weekdays ?? [1, 2, 3, 4, 5], calDays ?? []);
  const baseOf = new Map((baseActs ?? []).map((b) => [b.activity_id, b]));
  const personOf = new Map((profs ?? []).map((p) => [p.id, p.display_name]));
  const resName = new Map((resList ?? []).map((r) => [r.id, r.name]));
  const resOf = new Map<string, string[]>();
  for (const x of assigns ?? []) resOf.set(x.activity_id, [...(resOf.get(x.activity_id) ?? []), resName.get(x.resource_id) ?? '—']);

  const rows = (acts ?? []).map((a) => {
    const b = baseOf.get(a.id);
    const plan = b ? { start: b.start_date as string | null, finish: b.finish_date as string | null, duration: Number(b.duration) } : { start: a.early_start as string | null, finish: a.early_finish as string | null, duration: Number(a.duration) };
    return { ...a, planned: plannedPercent(plan, today, isWorking), actual: Number(a.percent_complete ?? 0), weight: Number(a.duration), done: a.status === 'done',
      who: [a.assignee_id ? personOf.get(a.assignee_id) : null, ...(resOf.get(a.id) ?? [])].filter(Boolean).join(', ') };
  });
  const summarize = (xs: typeof rows) => {
    const planned = weightedAverage(xs.map((x) => ({ value: x.planned, weight: x.weight })));
    const actual = weightedAverage(xs.map((x) => ({ value: x.actual, weight: x.weight })));
    return { planned, actual, dev: deviation(planned, actual), done: xs.filter((x) => x.done).length };
  };
  const total = summarize(rows);
  const groups = buildOutline(rows, nodes ?? []);
  const milestones = rows.filter((r) => r.duration === 0);
  const late = rows.filter((r) => !r.done && r.duration > 0 && r.planned !== null && r.planned - r.actual >= 1).sort((a, b) => (b.planned! - b.actual) - (a.planned! - a.actual));
  const horizon = addDays(today, 14);
  const upcoming = rows.filter((r) => !r.done && r.actual === 0 && r.early_start && String(r.early_start).slice(0, 10) >= today && String(r.early_start).slice(0, 10) <= horizon).sort((a, b) => String(a.early_start).localeCompare(String(b.early_start)));
  const ownerByRisk = new Map((riskRows ?? []).map((r) => [Number(r.number), r.owner_id as string | null]));
  const risks: ReportRisk[] = sortRisks((riskRows ?? []).map((r) => ({ ...r, id: String(r.number), number: Number(r.number), probability: Number(r.probability), impact: Number(r.impact), score: Number(r.score), due_date: (r.due_date as string | null) })))
    .filter((r) => isActive(r.status))
    .map((r) => ({ number: r.number, title: r.title, score: r.score, status: r.status, due_date: r.due_date, owner: personOf.get(ownerByRisk.get(r.number) ?? '') ?? '' }));
  const inProgress = rows.filter((r) => !r.done && r.actual > 0).length;

  return (
    <main>
      <div className="no-print">
        <ProjectNav id={id} code={project.code} name={project.name} current="report" />
        <div className="toolbar"><PrintButton /><span className="hint">Se imprime en hoja A4. En el diálogo de impresión elige «Guardar como PDF» para obtener el archivo.</span></div>
      </div>

      <ReportView project={project} start={sched?.computed_start ?? null} finish={sched?.computed_finish ?? null} base={lastBase ?? null} today={today}
        total={total} count={rows.length} inProgress={inProgress} late={late} upcoming={upcoming} milestones={milestones} groups={groups} risks={risks} />
    </main>
  );
}
