import { addDays } from '@/lib/calendar';
import { countWorking, type IsWorking } from '@/lib/planned';

export type MilestoneState = 'done' | 'late' | 'pending' | 'unscheduled';
export const MILESTONE_LABEL: Record<MilestoneState, { text: string; cls: string }> = {
  done: { text: 'Cumplido', cls: 'badge-ok' },
  late: { text: 'Atrasado', cls: 'badge-danger' },
  pending: { text: 'Pendiente', cls: 'badge-info' },
  unscheduled: { text: 'Sin fecha', cls: 'badge-neutral' },
};

/** Cumplido si está al 100 %; atrasado si pendiente y su fecha ya pasó; sin fecha si no se calculó el cronograma. */
export function milestoneState(date: string | null, percent: number, today: string): MilestoneState {
  if (percent >= 100) return 'done';
  if (!date) return 'unscheduled';
  return date < today ? 'late' : 'pending';
}

/** Días hábiles de diferencia entre dos fechas (positivo = `to` es posterior a `from`). Un día de diferencia = 1. */
export function workingDaysBetween(from: string, to: string, isWorking: IsWorking): number {
  if (from === to) return 0;
  if (to > from) return countWorking(addDays(from, 1), to, isWorking);
  return -countWorking(addDays(to, 1), from, isWorking);
}

/** «+2 d» (más tarde que la línea base), «−1 d» (antes), «Sin cambio», «—» si falta algún dato. */
export function formatShift(v: number | null): string {
  if (v === null) return '—';
  return v === 0 ? 'Sin cambio' : v > 0 ? `+${v} d` : `−${-v} d`;
}

export type DeadlineState = 'none' | 'met' | 'ok' | 'at_risk' | 'overdue' | 'missed';
export const DEADLINE_LABEL: Record<DeadlineState, { text: string; cls: string }> = {
  none: { text: 'Sin fecha límite', cls: 'badge-neutral' },
  met: { text: 'Cumplido a tiempo', cls: 'badge-ok' },
  ok: { text: 'Dentro del plazo', cls: 'badge-info' },
  at_risk: { text: 'Calculado fuera de plazo', cls: 'badge-warn' },
  overdue: { text: 'Vencido', cls: 'badge-danger' },
  missed: { text: 'Cumplido tarde', cls: 'badge-warn' },
};

/**
 * Estado frente a la fecha límite. Cumplido: «a tiempo» si el hito se cumplió y su fecha calculada no pasa del límite
 * (no se guarda la fecha real de cumplimiento, así que es una aproximación). Pendiente: «vencido» si hoy pasó el límite,
 * «calculado fuera de plazo» si el cronograma lo ubica después del límite, «dentro del plazo» en otro caso.
 */
export function deadlineState(scheduled: string | null, deadline: string | null, percent: number, today: string): DeadlineState {
  if (!deadline) return 'none';
  if (percent >= 100) return scheduled && scheduled > deadline ? 'missed' : 'met';
  if (today > deadline) return 'overdue';
  return scheduled && scheduled > deadline ? 'at_risk' : 'ok';
}

/** Días hábiles de margen entre la fecha calculada y el límite (negativo = el hito cae después del límite); null si falta un dato. */
export function deadlineMargin(scheduled: string | null, deadline: string | null, isWorking: IsWorking): number | null {
  return scheduled && deadline ? workingDaysBetween(scheduled, deadline, isWorking) : null;
}

/** Texto de margen: «3 d de margen», «Sin margen», «2 d fuera de plazo». */
export function formatMargin(v: number | null): string {
  if (v === null) return '—';
  return v === 0 ? 'Sin margen' : v > 0 ? `${v} d de margen` : `${-v} d fuera de plazo`;
}

/** ¿Pide atención? Vencido o calculado fuera de plazo. */
export const needsAttention = (s: DeadlineState): boolean => s === 'overdue' || s === 'at_risk';
