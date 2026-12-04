import Link from 'next/link';
import { formatDay } from '@/lib/dates';
import { redirect } from 'next/navigation';
import { messageFor } from '@/lib/errors';
import { DEADLINE_LABEL, deadlineState, groupByProject, sortByDue, type MyActivity } from '@/lib/my-activities';
import { STATUS_LABEL } from '@/lib/progress';
import { createClient } from '@/lib/supabase/server';
import { getAuthUser } from '@/lib/supabase/session';
import { reportMyProgress } from './actions';
import { PageHead } from '@/components/PageHead';

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: process.env.APP_TIMEZONE || 'America/La_Paz' }).format(new Date());

export default async function MyActivities({ searchParams }: { searchParams: Promise<{ error?: string; all?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: auth } = await getAuthUser(supabase);
  if (!auth.user) redirect('/login');
  const all = sp.all === '1';
  let q = supabase.from('activities')
    .select('id,project_id,name,duration,status,percent_complete,early_start,early_finish')
    .eq('assignee_id', auth.user.id);
  if (!all) q = q.neq('status', 'done');
  const { data: rows } = await q.limit(1000);
  const acts = sortByDue((rows ?? []) as (MyActivity & { duration: number; percent_complete: number })[]);
  const ids = [...new Set(acts.map((a) => a.project_id))];
  const { data: projects } = ids.length ? await supabase.from('projects').select('id,code,name,status').in('id', ids) : { data: [] };
  const proj = new Map((projects ?? []).map((p) => [p.id, p]));
  const groups = groupByProject(acts);
  const now = today();
  return (
    <main>
      <PageHead title="Mis actividades" sub={`${acts.length} actividad${acts.length === 1 ? '' : 'es'}${all ? '' : ' pendientes'}`}
        actions={<Link className="linkbtn" href={all ? '/mis-actividades' : '/mis-actividades?all=1'}>{all ? 'Ocultar terminadas' : 'Mostrar también las terminadas'}</Link>} />
      {sp.error && <p className="err" role="alert">{messageFor(sp.error)}</p>}
      {acts.length === 0 && <div className="card"><p className="empty">No tienes actividades asignadas{all ? '' : ' pendientes'}.</p></div>}
      {[...groups.entries()].map(([pid, list]) => {
        const p = proj.get(pid);
        const writable = !!p && !['closed', 'cancelled'].includes(p.status);
        return (
          <div className="card flush" key={pid}>
            <div className="group-title"><h2>{p ? <Link href={`/projects/${pid}`}>{p.code} · {p.name}</Link> : 'Proyecto'}</h2><span className="hint">{list.length} actividad{list.length === 1 ? '' : 'es'}</span></div>
            <table className="acts">
              <thead><tr><th>Actividad</th><th>Inicio</th><th>Fin</th><th>Plazo</th><th className="avance">Avance</th></tr></thead>
              <tbody>{list.map((a) => {
                const d = deadlineState(a.early_finish, a.status, now);
                return (
                  <tr key={a.id}>
                    <td>{a.name}</td><td data-l="Inicio">{formatDay(a.early_start)}</td><td data-l="Fin">{formatDay(a.early_finish)}</td>
                    <td data-l="Plazo" className={d === 'overdue' ? 'over' : undefined}>{DEADLINE_LABEL[d]}</td>
                    <td className="avance">
                      <span className="mbar" aria-hidden="true"><i style={{ width: `${Math.min(100, Math.max(0, Number(a.percent_complete)))}%` }} /></span>
                      <span className="avance-txt">{a.percent_complete} % · {STATUS_LABEL[a.status] ?? a.status}</span>
                      {writable && (
                        <form action={reportMyProgress} className="row" style={{ flexWrap: 'nowrap' }}>
                          <input type="hidden" name="activity" value={a.id} />{all && <input type="hidden" name="all" value="1" />}
                          {a.duration === 0 ? (
                            <select name="percent" defaultValue={String(a.percent_complete)} aria-label={`Estado del hito ${a.name}`}>
                              <option value="0">Pendiente</option><option value="100">Cumplido</option>
                            </select>
                          ) : (
                            <input name="percent" type="number" min={0} max={100} step={1} defaultValue={a.percent_complete} aria-label={`Avance de ${a.name} (%)`} style={{ width: '5rem' }} />
                          )}
                          <button className="secondary" style={{ marginTop: 0 }}>Guardar</button>
                        </form>
                      )}
                    </td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        );
      })}
    </main>
  );
}
