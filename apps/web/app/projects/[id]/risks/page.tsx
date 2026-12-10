import { notFound, redirect } from 'next/navigation';
import { ProjectNav } from '@/components/ProjectNav';
import { formatDay, todayIso } from '@/lib/dates';
import { messageFor } from '@/lib/errors';
import { UUID_RE } from '@/lib/http';
import {
  IMPACT_LABEL, LEVEL_BADGE, LEVEL_LABEL, PROBABILITY_LABEL, RESPONSE_LABEL, RISK_RESPONSES, RISK_STATUSES, STATUS_LABEL,
  heatMatrix, isActive, parseRiskForm, riskCode, riskErrorCode, riskLevel, riskSummary, sortRisks, type RiskStatus, type RiskResponse,
} from '@/lib/risks';
import { createClient } from '@/lib/supabase/server';

const back = (project: string, error = '') => redirect(`/projects/${project}/risks${error ? `?error=${error}` : ''}`);

async function addRisk(formData: FormData) {
  'use server';
  const project = String(formData.get('project'));
  if (!UUID_RE.test(project)) redirect('/projects');
  const parsed = parseRiskForm(formData);
  if (!parsed.ok) return back(project, parsed.error);
  const supabase = await createClient();
  const { data: p } = await supabase.from('projects').select('organization_id').eq('id', project).maybeSingle();
  if (!p) return back(project, 'project_not_found');
  const { error } = await supabase.from('project_risks').insert({ organization_id: p.organization_id, project_id: project, ...parsed.value });
  back(project, riskErrorCode(error));
}

async function updateRisk(formData: FormData) {
  'use server';
  const project = String(formData.get('project'));
  const id = String(formData.get('id'));
  if (!UUID_RE.test(project) || !UUID_RE.test(id)) redirect('/projects');
  const parsed = parseRiskForm(formData);
  if (!parsed.ok) return back(project, parsed.error);
  const supabase = await createClient();
  const { data, error } = await supabase.from('project_risks').update(parsed.value).eq('id', id).eq('project_id', project).select('id');
  back(project, error ? riskErrorCode(error) : !data?.length ? 'forbidden' : '');
}

async function deleteRisk(formData: FormData) {
  'use server';
  const project = String(formData.get('project'));
  const id = String(formData.get('id'));
  if (!UUID_RE.test(project) || !UUID_RE.test(id)) redirect('/projects');
  const supabase = await createClient();
  const { data, error } = await supabase.from('project_risks').delete().eq('id', id).eq('project_id', project).select('id');
  back(project, error ? riskErrorCode(error) : !data?.length ? 'forbidden' : '');
}

export default async function RisksPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: project }, { data: canWrite }, { data: risks }, { data: mem }] = await Promise.all([
    supabase.from('projects').select('id,code,name,status').eq('id', id).maybeSingle(),
    supabase.rpc('can_write_notes', { p_project: id }),
    supabase.from('project_risks').select('id,number,title,description,probability,impact,score,status,response,mitigation,owner_id,due_date').eq('project_id', id),
    supabase.from('project_members').select('user_id').eq('project_id', id),
  ]);
  if (!project) notFound();
  const userIds = [...new Set((mem ?? []).map((m) => m.user_id as string))];
  const { data: profs } = userIds.length ? await supabase.from('profiles').select('id,display_name').in('id', userIds) : { data: [] as { id: string; display_name: string }[] };
  const people = (profs ?? []).map((p) => ({ id: p.id as string, name: (p.display_name as string) || 'Sin nombre' })).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const nameOf = new Map(people.map((p) => [p.id, p.name]));
  const today = todayIso(process.env.APP_TIMEZONE || 'America/La_Paz');
  const list = sortRisks((risks ?? []).map((r) => ({ ...r, number: Number(r.number), probability: Number(r.probability), impact: Number(r.impact), score: Number(r.score), due_date: (r.due_date as string | null) })));
  const sum = riskSummary(list, today);
  const matrix = heatMatrix(list);
  const closedProject = project.status === 'closed' || project.status === 'cancelled';
  const canEdit = canWrite === true && !closedProject;

  const form = (r?: (typeof list)[number]) => (
    <form action={r ? updateRisk : addRisk}>
      <input type="hidden" name="project" value={id} />
      {r && <input type="hidden" name="id" value={r.id} />}
      <label htmlFor={`t-${r?.id ?? 'new'}`}>Riesgo</label>
      <input id={`t-${r?.id ?? 'new'}`} name="title" required maxLength={200} defaultValue={r?.title ?? ''} placeholder="Qué podría pasar" />
      <label htmlFor={`d-${r?.id ?? 'new'}`}>Descripción (opcional)</label>
      <textarea id={`d-${r?.id ?? 'new'}`} name="description" rows={2} maxLength={2000} defaultValue={r?.description ?? ''} />
      <div className="row">
        <div><label htmlFor={`p-${r?.id ?? 'new'}`}>Probabilidad</label>
          <select id={`p-${r?.id ?? 'new'}`} name="probability" defaultValue={String(r?.probability ?? 3)}>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} · {PROBABILITY_LABEL[n]}</option>)}</select></div>
        <div><label htmlFor={`i-${r?.id ?? 'new'}`}>Impacto</label>
          <select id={`i-${r?.id ?? 'new'}`} name="impact" defaultValue={String(r?.impact ?? 3)}>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} · {IMPACT_LABEL[n]}</option>)}</select></div>
        <div><label htmlFor={`s-${r?.id ?? 'new'}`}>Estado</label>
          <select id={`s-${r?.id ?? 'new'}`} name="status" defaultValue={r?.status ?? 'open'}>{RISK_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</select></div>
      </div>
      <div className="row">
        <div><label htmlFor={`r-${r?.id ?? 'new'}`}>Respuesta</label>
          <select id={`r-${r?.id ?? 'new'}`} name="response" defaultValue={r?.response ?? ''}><option value="">(sin definir)</option>{RISK_RESPONSES.map((s) => <option key={s} value={s}>{RESPONSE_LABEL[s]}</option>)}</select></div>
        <div><label htmlFor={`o-${r?.id ?? 'new'}`}>Responsable</label>
          <select id={`o-${r?.id ?? 'new'}`} name="owner" defaultValue={r?.owner_id ?? ''}><option value="">(sin asignar)</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
        <div><label htmlFor={`f-${r?.id ?? 'new'}`}>Fecha límite</label>
          <input id={`f-${r?.id ?? 'new'}`} type="date" name="due_date" defaultValue={r?.due_date?.slice(0, 10) ?? ''} /></div>
      </div>
      <label htmlFor={`m-${r?.id ?? 'new'}`}>Plan de mitigación (opcional)</label>
      <textarea id={`m-${r?.id ?? 'new'}`} name="mitigation" rows={2} maxLength={2000} defaultValue={r?.mitigation ?? ''} />
      <button>{r ? 'Guardar cambios' : 'Registrar riesgo'}</button>
    </form>
  );

  return (
    <main>
      <ProjectNav id={id} code={project.code} name={project.name} current="risks" />
      {sp.error && <p className="err" role="alert">{messageFor(sp.error)}</p>}

      <section className="kpis">
        <div className="kpi"><span className="kpi-label">Riesgos activos</span><span className="kpi-value">{sum.active}</span></div>
        <div className={`kpi${sum.high > 0 ? ' kpi-danger' : ''}`}><span className="kpi-label">Con nivel alto</span><span className="kpi-value">{sum.high}</span></div>
        <div className={`kpi${sum.overdue > 0 ? ' kpi-warn' : ''}`}><span className="kpi-label">Con fecha vencida</span><span className="kpi-value">{sum.overdue}</span></div>
        <div className="kpi"><span className="kpi-label">Ocurrieron</span><span className="kpi-value">{sum.materialized}</span></div>
      </section>

      <section className="card" aria-labelledby="heat-title">
        <h2 id="heat-title">Matriz de riesgos activos</h2>
        <div className="heat" role="table" aria-label="Matriz de probabilidad por impacto">
          <div className="heat-axis-y" aria-hidden="true">Impacto</div>
          <div className="heat-grid">
            {matrix.map((row) => row.map((c) => (
              <div key={`${c.impact}-${c.probability}`} role="cell" className={`heat-cell heat-${c.level}${c.count > 0 ? ' has' : ''}`}
                aria-label={`Impacto ${c.impact}, probabilidad ${c.probability}: ${c.count} riesgo${c.count === 1 ? '' : 's'}`}>
                {c.count > 0 ? c.count : ''}
              </div>
            )))}
          </div>
          <div className="heat-axis-x" aria-hidden="true">Probabilidad</div>
        </div>
        <p className="hint">Nivel = probabilidad × impacto: 15 a 25 alto, 8 a 14 medio, 1 a 7 bajo. Solo cuentan los riesgos abiertos o en mitigación.</p>
      </section>

      {canEdit && <details className="panel"><summary>Registrar riesgo</summary><div className="panel-body">{form()}</div></details>}
      {!canEdit && canWrite === true && closedProject && <p className="hint">El proyecto está cerrado: el registro es de solo lectura.</p>}

      <section className="card flush">
        <div className="group-title"><h2>Registro</h2><span className="hint">{list.length} riesgo{list.length === 1 ? '' : 's'}</span></div>
        {list.length === 0 ? <p className="empty">Aún no hay riesgos registrados. Anota qué podría salir mal, qué tan probable es y quién lo vigila.</p> : (
          <table className="acts"><thead><tr><th>Riesgo</th><th className="num">P</th><th className="num">I</th><th>Nivel</th><th>Estado</th><th>Responsable</th><th>Fecha límite</th></tr></thead>
            <tbody>{list.map((r) => {
              const lvl = riskLevel(r.score); const overdue = isActive(r.status) && r.due_date !== null && r.due_date.slice(0, 10) < today;
              return (
                <tr key={r.id} className={r.status === 'closed' ? 'done' : undefined}>
                  <td><strong>{riskCode(r.number)}</strong> {r.title}
                    {r.description && <div className="hint">{r.description}</div>}
                    {r.mitigation && <div className="hint">{r.response ? `${RESPONSE_LABEL[r.response as RiskResponse]}: ` : 'Mitigación: '}{r.mitigation}</div>}
                    {canEdit && (
                      <details className="actedit"><summary>Editar</summary>
                        {form(r)}
                        <form action={deleteRisk}><input type="hidden" name="project" value={id} /><input type="hidden" name="id" value={r.id} /><button className="danger">Eliminar riesgo</button></form>
                      </details>
                    )}
                  </td>
                  <td className="num" data-l="Probabilidad">{r.probability}</td><td className="num" data-l="Impacto">{r.impact}</td>
                  <td data-l="Nivel"><span className={`badge ${LEVEL_BADGE[lvl]}`}>{LEVEL_LABEL[lvl]} · {r.score}</span></td>
                  <td data-l="Estado">{STATUS_LABEL[r.status as RiskStatus] ?? r.status}</td>
                  <td data-l="Responsable">{r.owner_id ? nameOf.get(r.owner_id as string) ?? '—' : '—'}</td>
                  <td data-l="Fecha límite" className={overdue ? 'over' : undefined}>{r.due_date ? formatDay(r.due_date) : '—'}{overdue ? ' (vencida)' : ''}</td>
                </tr>);
            })}</tbody></table>
        )}
      </section>
    </main>
  );
}
