import type { ReactNode } from 'react';

export type PulseStat = { label: string; value: string; tone?: 'ok' | 'warn' | 'danger' | 'neutral'; hint?: string; wide?: boolean };

/**
 * Resumen del proyecto en una sola barra: el relleno es lo ejecutado y la marca vertical es dónde
 * debería ir hoy según el plan. Si el relleno no llega a la marca, el proyecto va atrasado.
 */
export function ProgressPulse({ actual, planned, devLabel, devClass, stats, footer }: {
  actual: number; planned: number | null; devLabel: string; devClass: string; stats: PulseStat[]; footer?: ReactNode;
}) {
  const clamp = (n: number) => Math.min(100, Math.max(0, n));
  const summary = planned === null ? `Ejecutado ${actual} %. Sin avance planificado todavía.` : `Ejecutado ${actual} %, planificado a hoy ${planned} %. ${devLabel}.`;
  return (
    <section className="pulse" aria-label="Avance del proyecto">
      <div className="pulse-head">
        <p className="pulse-main"><span className="pulse-num">{actual}<small> %</small></span><span className="pulse-cap">ejecutado</span></p>
        <p className="pulse-plan"><span className="pulse-num2">{planned === null ? '—' : `${planned} %`}</span><span className="pulse-cap">planificado a hoy</span></p>
        <span className={`badge ${devClass} pulse-dev`}>{devLabel}</span>
      </div>
      <div className="pulse-track" role="img" aria-label={summary}>
        <i className="pulse-fill" style={{ width: `${clamp(actual)}%` }} />
        {planned !== null && <b className="pulse-mark" style={{ left: `${clamp(planned)}%` }}><span>Plan</span></b>}
      </div>
      <ul className="pulse-stats">
        {stats.map((s) => (
          <li key={s.label} className={[s.tone ? `st-${s.tone}` : '', s.wide ? 'wide' : ''].filter(Boolean).join(' ') || undefined}><strong>{s.value}</strong><span>{s.label}</span>{s.hint && <em>{s.hint}</em>}</li>
        ))}
      </ul>
      {footer}
    </section>
  );
}
