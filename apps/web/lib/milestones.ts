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
