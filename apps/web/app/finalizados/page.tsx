import Link from 'next/link';
import { redirect } from 'next/navigation';
import { PageHead } from '@/components/PageHead';
import { FINISHED_STATUSES, projectStatusLabel } from '@/lib/project-status';
import { createClient } from '@/lib/supabase/server';

export default async function Finished() {
  const supabase = await createClient();
  const [{ data: orgs }, { data: projects }] = await Promise.all([
    supabase.from('organizations').select('id,name').order('name'),
    supabase.from('projects').select('id,code,name,status,progress_percent,planned_end,status_changed_at').in('status', [...FINISHED_STATUSES]).is('deleted_at', null).order('status_changed_at', { ascending: false }),
  ]);
  if (!orgs?.length) redirect('/onboarding');
  const tz = process.env.APP_TIMEZONE || 'America/La_Paz';
  const day = (iso: string) => new Intl.DateTimeFormat('es-BO', { dateStyle: 'medium', timeZone: tz }).format(new Date(iso));
  return (
    <main>
      <PageHead title="Proyectos finalizados" sub={orgs[0].name} actions={<Link className="linkbtn" href="/projects">Proyectos activos</Link>} />
      <div className="card flush">
        {projects && projects.length > 0 ? (
          <table className="acts"><thead><tr><th>Código</th><th>Nombre</th><th>Estado</th><th>Avance</th><th>Fecha de cierre</th></tr></thead>
            <tbody>{projects.map((p) => (
              <tr key={p.id}>
                <td data-l="Código">{p.code}</td>
                <td><Link href={`/projects/${p.id}`}>{p.name}</Link></td>
                <td data-l="Estado">{projectStatusLabel(p.status)}</td>
                <td data-l="Avance">{Number(p.progress_percent ?? 0)} %</td>
                <td data-l="Cierre">{day(p.status_changed_at)}</td>
              </tr>
            ))}</tbody></table>
        ) : <p className="empty">Aún no hay proyectos cerrados ni cancelados. Cuando un proyecto pase a «Cerrado» o «Cancelado» aparecerá aquí.</p>}
      </div>
    </main>
  );
}
