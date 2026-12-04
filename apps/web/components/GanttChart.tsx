import { formatDay } from '@/lib/dates';
import { toPoints, type GanttLayout } from '@/lib/gantt/layout';

/** Gantt de solo lectura (SVG en el servidor). Las fechas vienen del motor; aquí solo se dibujan. */
const barClass = (b: { critical: boolean; done: boolean }) => `g-bar${b.done ? ' g-done' : b.critical ? ' g-critical' : ''}`;

export function GanttChart({ layout, editable = false }: { layout: GanttLayout; editable?: boolean }) {
  const { width, height, headerHeight: head, rowHeight: rowH, bars, links, ticks, weekends } = layout;
  if (bars.length === 0) return null;
  const critical = bars.filter((b) => b.critical).length;
  return (
    <div className="gantt-scroll" tabIndex={0} aria-label="Diagrama de Gantt, desplazable">
      <svg
        width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img"
        aria-label={`Diagrama de Gantt con ${bars.length} actividades, ${critical} en la ruta crítica. La misma información está en la tabla de abajo.`}
        style={{ display: 'block' }}
      >
        <defs>
          <marker id="gantt-arrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
            <path d="M0,0 L6,3 L0,6 z" className="g-arrow" />
          </marker>
        </defs>
        {weekends.map((w) => <rect key={w.x} x={w.x} y={head} width={w.width} height={height - head} className="g-weekend" />)}
        {ticks.map((t) => (
          <g key={t.x}>
            <line x1={t.x} x2={t.x} y1={t.major ? 0 : head - 10} y2={height} className={t.major ? 'g-grid-major' : 'g-grid'} />
            <text x={t.x + 3} y={t.major ? 14 : head - 14} className="g-tick">{t.label}</text>
          </g>
        ))}
        {bars.map((b) => (
          <line key={`r${b.row}`} x1={0} x2={width} y1={head + (b.row + 1) * rowH} y2={head + (b.row + 1) * rowH} className="g-grid" />
        ))}
        {links.map((l) => (
          <polyline key={l.key} points={toPoints(l.points)} fill="none" markerEnd="url(#gantt-arrow)"
            className={l.critical ? 'g-link g-link-critical' : 'g-link'} />
        ))}
        {bars.map((b) => (
          <g key={b.id} {...(editable ? { 'data-bar': b.id, tabIndex: 0, role: 'button', 'aria-label': `${b.label}, inicio ${b.start}. Flechas izquierda y derecha para mover un día, Enter para guardar, Escape para cancelar.`, className: 'g-draggable' } : {})}>
            <title>{`${b.label}: ${formatDay(b.start)}${b.milestone ? '' : ` → ${formatDay(b.finish)}`} · ${b.percent} %${b.done ? ' (terminada)' : ''}${b.critical ? ' (ruta crítica)' : ''}`}</title>
            {b.milestone ? (
              <polygon points={`${b.x + b.width / 2},${b.y} ${b.x + b.width},${b.y + b.height / 2} ${b.x + b.width / 2},${b.y + b.height} ${b.x},${b.y + b.height / 2}`}
                className={barClass(b)} />
            ) : (
              <>
                <rect x={b.x} y={b.y} width={b.width} height={b.height} rx={3} className={barClass(b)} />
                {b.percent > 0 && !b.done && <rect x={b.x} y={b.y + b.height - 5} width={(b.width * b.percent) / 100} height={5} rx={2} className="g-progress" />}
              </>
            )}
            {editable && !b.milestone && (
              <rect data-handle={b.id} x={b.x + b.width - 5} y={b.y} width={8} height={b.height} className="g-handle"><title>Arrastra para cambiar la duración</title></rect>
            )}
            <text x={b.x + b.width + 6} y={b.y + b.height / 2 + 4} className="g-label">{b.label}</text>
          </g>
        ))}
      </svg>
    </div>
  );
}
