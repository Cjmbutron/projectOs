import Link from 'next/link';
import { redirect } from 'next/navigation';
import { HEALTH_BADGE, HEALTH_LABEL, isHealth, parseThresholds, summarizeHealth } from '@/lib/health';
import { messageFor } from '@/lib/errors';
import { countOverdue, projectKpis, riskCountsByProject, riskKpi } from '@/lib/kpis';
import { createClient } from '@/lib/supabase/server';
import { getAuthUser } from '@/lib/supabase/session';
import { PageHead } from '@/components/PageHead';
import { isFinished, projectStatusLabel } from '@/lib/project-status';

async function createProject(formData: FormData) {
  'use server';
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const uid = claims?.claims?.sub;
  const org = String(formData.get('org'));
  if (!uid) redirect('/login');
  const { data, error } = await supabase.rpc('create_project', {
    p_org: org,
    p_code: String(formData.get('code') ?? '').trim(),
    p_name: String(formData.get('name') ?? '').trim(),
    p_responsible: uid,
    p_methodology: 'predictive',
  });
  if (error) redirect(`/projects?error=${encodeURIComponent(error.message.split('\n')[0].slice(0, 40))}`);
  redirect(`/projects/${data}`);
}

async function saveThresholds(formData: FormData) {
  'use server';
  const org = String(formData.get('org'));
  const parsed = parseThresholds(formData);
  if (!parsed.ok) redirect(`/projects?error=${parsed.error}`);
  const supabase = await createClient();
  const { data, error } = await supabase.from('organizations')
    .update({ health_amber_days: (parsed as { amber: number }).amber, health_red_days: (parsed as { red: number }).red })
    .eq('id', org).select('id');
  redirect(`/projects${error ? '?error=invalid_thresholds' : !data?.length ? '?error=forbidden' : ''}`);
}

function riskCell(c?: { active: number; high: number }) {
  if (!c) return '—';
  return <>{c.active} {c.active === 1 ? 'activo' : 'activos'}{c.high > 0 && <> · <span className="badge-danger">{c.high} alto{c.high === 1 ? '' : 's'}</span></>}</>;
}

export default async function Projects({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  // Organizaciones, proyectos y sesión salen a la vez; solo «mis actividades» espera a saber quién es la persona.
  const [{ data: orgs }, { data: projects }, { data: auth }, { data: riskRows }] = await Promise.all([
    supabase.from('organizations').select('id,name,health_amber_days,health_red_days').order('name'),
    supabase.from('projects').select('id,code,name,status,health,progress_percent,organization_id').is('deleted_at', null).order('code'),
    getAuthUser(supabase),
    supabase.from('project_risks').select('project_id,status,score,due_date').in('status', ['open', 'mitigating']).limit(5000),
  ]);
  if (!orgs || orgs.length === 0) redirect('/onboarding');
  const todayIso = new Intl.DateTimeFormat('en-CA', { timeZone: process.env.APP_TIMEZONE || 'America/La_Paz' }).format(new Date());
  let overdueMine: number | null = null;
  if (auth.user) {
    const { data: mine } = await supabase.from('activities').select('early_finish,status').eq('assignee_id', auth.user.id).neq('status', 'done').limit(1000);
    overdueMine = countOverdue(mine ?? [], todayIso);
  }
  const riskCounts = riskCountsByProject(riskRows ?? [], todayIso);
  const active = (projects ?? []).filter((p) => !isFinished(p.status));
  const finishedCount = (projects ?? []).length - active.length;
  const kpis = projectKpis(active, overdueMine);
  const rk = riskKpi(riskCounts);
  if (rk) kpis.splice(2, 0, rk);
  return (
    <main>
      <PageHead title="Proyectos" sub={orgs[0].name} actions={finishedCount > 0 ? <Link className="linkbtn" href="/finalizados">Finalizados ({finishedCount})</Link> : undefined} />
      <section className="kpis" aria-label="Indicadores">
        {kpis.map((k) => (
          <div key={k.key} className={`kpi kpi-${k.tone}`}>
            <span className="kpi-label">{k.label}</span>
            <span className="kpi-value">{k.value}</span>
            <span className="kpi-hint">{k.hint}</span>
          </div>
        ))}
      </section>
      {active.length > 0 && (
        <p className="chips">
          {(['green', 'amber', 'red', 'unknown'] as const).map((h) => (
            <span key={h} className={HEALTH_BADGE[h]}>{HEALTH_LABEL[h]}: {summarizeHealth(active).counts[h]}</span>
          ))}
        </p>
      )}
      <div className="card flush">
        {active.length > 0 ? (
          <table className="acts"><thead><tr><th>Código</th><th>Nombre</th><th>Estado</th><th>Salud</th><th>Riesgos</th><th className="avance">Avance</th></tr></thead>
            <tbody>{active.map((p) => (
              <tr key={p.id}><td data-l="Código">{p.code}</td><td><Link href={`/projects/${p.id}`}>{p.name}</Link></td><td data-l="Estado">{projectStatusLabel(p.status)}</td><td data-l="Salud">{isHealth(p.health) ? <span className={HEALTH_BADGE[p.health]}>{HEALTH_LABEL[p.health]}</span> : '—'}</td><td data-l="Riesgos">{riskCell(riskCounts.get(p.id))}</td><td className="avance"><span className="mbar" aria-hidden="true"><i style={{ width: `${Math.min(100, Math.max(0, Number(p.progress_percent ?? 0)))}%` }} /></span><span className="avance-txt">{Number(p.progress_percent ?? 0)} %</span></td></tr>
            ))}</tbody></table>
        ) : <p className="empty">{finishedCount > 0 ? 'No hay proyectos activos; los terminados están en «Finalizados».' : 'Aún no hay proyectos. Crea el primero con «Nuevo proyecto».'}</p>}
      </div>
      <details className="panel" open={!!sp.error}><summary>Nuevo proyecto</summary><div className="panel-body"><form action={createProject}>
        <input type="hidden" name="org" value={orgs[0].id} />
        <label htmlFor="code">Código</label><input id="code" name="code" required maxLength={32} pattern="[A-Za-z0-9][A-Za-z0-9._-]*" />
        <label htmlFor="name">Nombre</label><input id="name" name="name" required maxLength={200} />
        <button>Crear proyecto</button>
        {sp.error && <p className="err" role="alert">{messageFor(sp.error)}</p>}
      </form></div></details>
      <details className="panel"><summary>Umbrales de salud</summary><div className="panel-body"><form action={saveThresholds}>
        <p style={{ color: 'var(--muted)', fontSize: '.9rem' }}>
          Atraso del fin del proyecto respecto de la última línea base, en días laborables: verde hasta el primer umbral,
          ámbar hasta el segundo, rojo por encima. Sin línea base o sin fechas calculadas: «Sin datos».
        </p>
        <input type="hidden" name="org" value={orgs[0].id} />
        <label htmlFor="amber">Verde hasta (días)</label><input id="amber" name="amber" type="number" min={0} max={3650} defaultValue={orgs[0].health_amber_days} required />
        <label htmlFor="red">Ámbar hasta (días)</label><input id="red" name="red" type="number" min={0} max={3650} defaultValue={orgs[0].health_red_days} required />
        <button>Guardar umbrales</button>
      </form></div></details>
    </main>
  );
}
