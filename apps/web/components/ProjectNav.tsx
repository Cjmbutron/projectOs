import Link from 'next/link';

// Secciones del proyecto. Una sola lista para que todas las pantallas muestren la misma navegación.
export const PROJECT_TABS = [
  { key: 'schedule', label: 'Cronograma', path: '' },
  { key: 'gantt', label: 'Gantt', path: '/gantt' },
  { key: 'board', label: 'Tablero', path: '/board' },
  { key: 'milestones', label: 'Hitos', path: '/milestones' },
  { key: 'risks', label: 'Riesgos', path: '/risks' },
  { key: 'calendar', label: 'Calendario', path: '/calendar' },
  { key: 'raci', label: 'RACI', path: '/raci' },
  { key: 'wbs', label: 'WBS y entregables', path: '/wbs' },
  { key: 'requirements', label: 'Requisitos', path: '/requirements' },
  { key: 'baseline', label: 'Líneas base', path: '/baseline' },
  { key: 'report', label: 'Informe', path: '/report' },
  { key: 'charter', label: 'Charter', path: '/charter' },
  { key: 'team', label: 'Equipo', path: '/team' },
] as const;

export type ProjectTab = (typeof PROJECT_TABS)[number]['key'];

/** Cabecera común: ruta de regreso, nombre del proyecto y pestañas de sección. */
export function ProjectNav({ id, code, name, current, asHeading = false }: { id: string; code: string; name: string; current: ProjectTab; asHeading?: boolean }) {
  const Title = asHeading ? 'h1' : 'p';
  return (
    <header className="phead">
      <Link href="/projects" className="crumb">Proyectos</Link>
      <Title className="ptitle"><span className="pcode">{code}</span>{name}</Title>
      <nav className="ptabs" aria-label="Secciones del proyecto">
        {PROJECT_TABS.map((t) => (
          <Link key={t.key} href={`/projects/${id}${t.path}`} aria-current={t.key === current ? 'page' : undefined}>{t.label}</Link>
        ))}
      </nav>
    </header>
  );
}
