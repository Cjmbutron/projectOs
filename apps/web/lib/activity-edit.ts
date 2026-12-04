import { isoDatePart } from '@/lib/dates';
import { UUID_RE } from '@/lib/http';

export type ActivityEdit =
  | { ok: true; activityId: string; name: string; duration: number; nodeId: string | null; milestone: boolean; deadline: string | null }
  | { ok: false; error: string };

/** Valida el formulario de edición de una actividad: nombre, duración (días hábiles; un hito vale 0) y nodo de la WBS (opcional). */
export function parseActivityEdit(f: { get(k: string): FormDataEntryValue | null }): ActivityEdit {
  const activityId = String(f.get('activity') ?? '');
  if (!UUID_RE.test(activityId)) return { ok: false, error: 'invalid_value' };
  const name = String(f.get('name') ?? '').trim();
  if (name.length < 1 || name.length > 200) return { ok: false, error: 'invalid_value' };
  const milestone = f.get('milestone') === 'on';
  const raw = milestone ? '0' : String(f.get('duration') ?? '').trim();
  const duration = Number(raw);
  if (raw === '' || !Number.isInteger(duration) || duration < 0 || duration > 36500) return { ok: false, error: 'invalid_value' };
  const node = String(f.get('node') ?? '');
  if (node !== '' && !UUID_RE.test(node)) return { ok: false, error: 'invalid_value' };
  // Fecha límite: solo para hitos (duración 0); en una tarea se descarta. Formato AAAA-MM-DD válido.
  const rawDeadline = String(f.get('deadline') ?? '').trim();
  if (rawDeadline !== '' && (!/^\d{4}-\d{2}-\d{2}$/.test(rawDeadline) || isoDatePart(rawDeadline) === null)) return { ok: false, error: 'invalid_value' };
  const deadline = duration === 0 && rawDeadline !== '' ? rawDeadline : null;
  return { ok: true, activityId, name, duration, nodeId: node === '' ? null : node, milestone, deadline };
}
