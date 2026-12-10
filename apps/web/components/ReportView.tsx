import { formatDay, formatRange } from '@/lib/dates';
import { DEADLINE_LABEL, deadlineState } from '@/lib/milestones';
import type { OutlineEntry } from '@/lib/activity-groups';
import { deviation, weightedAverage, type Deviation } from '@/lib/planned';
import { STATUS_LABEL } from '@/lib/progress';
import { LEVEL_LABEL, riskCode, riskLevel, STATUS_LABEL as RISK_STATUS_LABEL, type RiskStatus } from '@/lib/risks';
import { projectStatusLabel } from '@/lib/project-status';

export interface ReportRow {
  id: string; name: string; duration: number; early_start: string | null; early_finish: string | null;
  status: string; deadline: string | null; planned: number | null; actual: number; done: boolean; who: string;
}
export interface ReportRisk { number: number; title: string; score: number; status: string; owner: string; due_date: string | null }
export interface ReportSummary { planned: number | null; actual: number | null; dev: Deviation; done: number }

const pct = (v: number | null) => (v === null ? '—' : `${v} %`);
const summarize = (xs: ReportRow[]): ReportSummary => {
  const planned = weightedAverage(xs.map((x) => ({ value: x.planned, weight: x.duration })));
  const actual = weightedAverage(xs.map((x) => ({ value: x.actual, weight: x.duration })));
  return { planned, actual, dev: deviation(planned, actual), done: xs.filter((x) => x.done).length };
};

/** Informe de estado en hoja A4: solo presentación; los cálculos los hace la pantalla. */
export function ReportView({ project, start, finish, base, today, total, count, inProgress, late, upcoming, milestones, groups, risks }: {
  project: { code: string; name: string; status: string }; start: string | null; finish: string | null;
  base: { version: number; name: string | null } | null; today: string; total: ReportSummary; count: number; inProgress: number;
  late: ReportRow[]; upcoming: ReportRow[]; milestones: ReportRow[]; groups: OutlineEntry<ReportRow>[]; risks: ReportRisk[];
}) {
  const detail = groups;
  return (
    <article className="report">
        <header className="rep-head">
          <p className="rep-kicker">Informe de estado del proyecto</p>
          <h1>{project.code} · {project.name}</h1>
          <dl className="rep-meta">
            <div><dt>Estado</dt><dd>{projectStatusLabel(project.status)}</dd></div>
            <div><dt>Fecha del informe</dt><dd>{formatDay(today)}</dd></div>
            <div><dt>Plan</dt><dd>{start ? formatRange(start, finish) : 'Sin calcular'}</dd></div>
            <div><dt>Comparado con</dt><dd>{base ? `Línea base v${base.version}${base.name ? ` «${base.name}»` : ''}` : 'Cronograma actual (sin línea base)'}</dd></div>
          </dl>
        </header>

        <section className="rep-sec">
          <h2>Resumen</h2>
          <div className="rep-kpis">
            <div><strong>{pct(total.actual)}</strong><span>Avance ejecutado</span></div>
            <div><strong>{pct(total.planned)}</strong><span>Avance planificado a hoy</span></div>
            <div><strong>{total.dev.label}</strong><span>Desviación</span></div>
            <div><strong>{total.done} de {count}</strong><span>Actividades terminadas</span></div>
            <div><strong>{inProgress}</strong><span>En curso</span></div>
            <div><strong>{late.length}</strong><span>Atrasadas</span></div>
          </div>
          <p className="hint">El avance se pondera por la duración de cada actividad. El planificado usa los días hábiles del calendario del proyecto.</p>
        </section>

        <section className="rep-sec">
          <h2>Avance por grupo de la WBS</h2>
          {groups.length === 0 ? <p className="empty">Sin actividades.</p> : (
            <table className="rep-table"><thead><tr><th>Grupo</th><th className="num">Actividades</th><th className="num">Terminadas</th><th className="num">Planificado</th><th className="num">Ejecutado</th><th>Desviación</th></tr></thead>
              <tbody>{groups.map((g) => { const t = summarize(g.all); return (
                <tr key={g.key}><td style={{ paddingLeft: `${0.5 + g.depth * 1}rem` }}>{g.code ? `${g.code} · ` : ''}{g.name}</td><td className="num">{g.all.length}</td><td className="num">{t.done}</td><td className="num">{pct(t.planned)}</td><td className="num">{pct(t.actual)}</td><td>{t.dev.label}</td></tr>); })}</tbody></table>
          )}
        </section>

        <section className="rep-sec">
          <h2>Hitos</h2>
          {milestones.length === 0 ? <p className="empty">Este proyecto no tiene hitos.</p> : (
            <table className="rep-table"><thead><tr><th>Hito</th><th>Fecha</th><th>Fecha límite</th><th>Estado</th></tr></thead>
              <tbody>{milestones.map((m) => (
                <tr key={m.id}><td>{m.name}</td><td className="nw">{formatDay(m.early_start)}</td><td>{m.deadline ? formatDay(m.deadline) : '—'}</td>
                  <td>{m.done ? 'Cumplido' : ''}{!m.done && (m.deadline ? DEADLINE_LABEL[deadlineState(m.early_start, m.deadline, m.actual, today)].text : (m.early_start && String(m.early_start).slice(0, 10) < today ? 'Atrasado' : 'Pendiente'))}</td></tr>))}</tbody></table>
          )}
        </section>

        <section className="rep-sec">
          <h2>Riesgos activos</h2>
          {risks.length === 0 ? <p className="empty">No hay riesgos activos registrados.</p> : (
            <table className="rep-table"><thead><tr><th>Riesgo</th><th>Nivel</th><th>Estado</th><th>Responsable</th><th>Fecha límite</th></tr></thead>
              <tbody>{risks.map((r) => (
                <tr key={r.number}><td>{riskCode(r.number)} · {r.title}</td><td>{LEVEL_LABEL[riskLevel(r.score)]} ({r.score})</td><td>{RISK_STATUS_LABEL[r.status as RiskStatus] ?? r.status}</td>
                  <td>{r.owner || '—'}</td><td className="nw">{r.due_date ? formatDay(r.due_date) : '—'}</td></tr>))}</tbody></table>
          )}
        </section>

        <section className="rep-sec">
          <h2>Actividades atrasadas</h2>
          {late.length === 0 ? <p className="empty">No hay actividades atrasadas respecto del plan.</p> : (
            <table className="rep-table"><thead><tr><th>Actividad</th><th>Fin planificado</th><th className="num">Planificado</th><th className="num">Ejecutado</th><th className="num">Atraso</th><th>Responsables</th></tr></thead>
              <tbody>{late.map((a) => (
                <tr key={a.id}><td>{a.name}</td><td className="nw">{formatDay(a.early_finish)}</td><td className="num">{pct(a.planned)}</td><td className="num">{pct(a.actual)}</td><td className="num">{a.planned! - a.actual} pts</td><td>{a.who || '—'}</td></tr>))}</tbody></table>
          )}
        </section>

        <section className="rep-sec">
          <h2>Próximos 14 días</h2>
          {upcoming.length === 0 ? <p className="empty">No hay actividades por iniciar en los próximos 14 días.</p> : (
            <table className="rep-table"><thead><tr><th>Actividad</th><th>Inicio</th><th>Fin</th><th>Responsables</th></tr></thead>
              <tbody>{upcoming.map((a) => (<tr key={a.id}><td>{a.name}</td><td className="nw">{formatDay(a.early_start)}</td><td className="nw">{formatDay(a.early_finish)}</td><td>{a.who || '—'}</td></tr>))}</tbody></table>
          )}
        </section>

        <section className="rep-sec rep-break">
          <h2>Detalle de actividades</h2>
          {detail.length === 0 ? <p className="empty">Sin actividades.</p> : (
            <table className="rep-table rep-detail"><thead><tr><th>Actividad</th><th className="num">Días</th><th>Inicio</th><th>Fin</th><th className="num">Plan.</th><th className="num">Ejec.</th><th>Estado</th><th>Responsables</th></tr></thead>
              {detail.map((g) => (
                <tbody key={g.key}>
                  <tr className="rep-grp"><th colSpan={8} style={{ paddingLeft: `${0.5 + g.depth * 1}rem` }}>{g.code ? `${g.code} · ` : ''}{g.name}</th></tr>
                  {g.items.map((a) => (
                    <tr key={a.id}><td style={{ paddingLeft: `${0.5 + (g.depth + 1) * 1}rem` }}>{a.name}</td><td className="num">{a.duration}</td><td className="nw">{formatDay(a.early_start)}</td><td className="nw">{formatDay(a.early_finish)}</td>
                      <td className="num">{pct(a.planned)}</td><td className="num">{pct(a.actual)}</td><td>{STATUS_LABEL[a.status as string] ?? a.status}</td><td>{a.who || '—'}</td></tr>))}
                </tbody>))}
            </table>
          )}
        </section>

        <section className="rep-sec rep-sign">
          <h2>Observaciones y firmas</h2>
          <div className="rep-notes" aria-label="Espacio para observaciones" />
          <div className="rep-sigs"><div><span>Elaborado por</span></div><div><span>Revisado por</span></div><div><span>Aprobado por</span></div></div>
        </section>
      </article>
  );
}
