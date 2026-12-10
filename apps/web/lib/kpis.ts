import { deadlineState } from '@/lib/my-activities';
import { summarizeHealth } from '@/lib/health';
import { isActive, riskLevel } from '@/lib/risks';

export interface Kpi { key: string; label: string; value: string; hint: string; tone: 'accent' | 'ok' | 'warn' | 'danger' | 'neutral' }

/** Avance medio de los proyectos (entero, redondeado); sin proyectos → null. Valores fuera de 0–100 se acotan. */
export function averageProgress(rows: { progress_percent: number | string | null }[]): number | null {
  if (rows.length === 0) return null;
  const sum = rows.reduce((n, r) => n + Math.min(100, Math.max(0, Number(r.progress_percent ?? 0) || 0)), 0);
  return Math.round(sum / rows.length);
}

/** Actividades propias vencidas (fin calculado anterior a hoy y sin terminar). */
export function countOverdue(rows: { early_finish: string | null; status: string }[], today: string): number {
  return rows.filter((a) => deadlineState(a.early_finish, a.status, today) === 'overdue').length;
}

/** Tarjetas de la lista de proyectos. El hint repite el estado en palabras: el color no es la única señal. */
export function projectKpis(
  projects: { health: string; progress_percent: number | string | null }[],
  overdueMine: number | null,
): Kpi[] {
  const sum = summarizeHealth(projects);
  const risk = sum.counts.amber + sum.counts.red;
  const avg = averageProgress(projects);
  const out: Kpi[] = [
    { key: 'projects', label: 'Proyectos', value: String(sum.total), hint: `${sum.counts.green} en verde`, tone: 'accent' },
    { key: 'risk', label: 'En riesgo', value: String(risk), hint: risk === 0 ? 'Ninguno en ámbar ni rojo' : `${sum.counts.amber} en ámbar · ${sum.counts.red} en rojo`, tone: sum.counts.red > 0 ? 'danger' : risk > 0 ? 'warn' : 'ok' },
    { key: 'progress', label: 'Avance medio', value: avg === null ? '—' : `${avg} %`, hint: avg === null ? 'Sin proyectos' : 'Promedio simple de proyectos', tone: 'neutral' },
  ];
  if (overdueMine !== null) {
    out.push({ key: 'overdue', label: 'Mis actividades vencidas', value: String(overdueMine), hint: overdueMine === 0 ? 'Estás al día' : 'Revisa «Mis actividades»', tone: overdueMine > 0 ? 'danger' : 'ok' });
  }
  return out;
}

export interface RiskRow { project_id: string; status: string; score: number; due_date: string | null }

/** Riesgos activos por proyecto: total, de nivel alto y con fecha límite vencida. */
export function riskCountsByProject(rows: RiskRow[], today: string): Map<string, { active: number; high: number; overdue: number }> {
  const out = new Map<string, { active: number; high: number; overdue: number }>();
  for (const r of rows) {
    if (!isActive(r.status)) continue;
    const c = out.get(r.project_id) ?? { active: 0, high: 0, overdue: 0 };
    c.active++;
    if (riskLevel(r.score) === 'high') c.high++;
    if (r.due_date !== null && r.due_date.slice(0, 10) < today) c.overdue++;
    out.set(r.project_id, c);
  }
  return out;
}

/** Tarjeta de riesgos de la cartera: solo se muestra si hay al menos un riesgo activo, para no ensuciar pantallas que no los usan. */
export function riskKpi(counts: Map<string, { active: number; high: number; overdue: number }>): Kpi | null {
  let active = 0, high = 0, overdue = 0;
  for (const c of counts.values()) { active += c.active; high += c.high; overdue += c.overdue; }
  if (active === 0) return null;
  return {
    key: 'risks', label: 'Riesgos de nivel alto', value: String(high),
    hint: `${active} ${active === 1 ? 'activo' : 'activos'}${overdue > 0 ? ` · ${overdue} con fecha vencida` : ''}`,
    tone: high > 0 ? 'danger' : overdue > 0 ? 'warn' : 'ok',
  };
}
