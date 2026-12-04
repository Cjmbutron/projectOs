import { describe, expect, it } from 'vitest';
import { parseActivityEdit } from '@/lib/activity-edit';

const A = '11111111-1111-4111-8111-111111111111', N = '22222222-2222-4222-8222-222222222222';
const form = (o: Record<string, string>) => ({ get: (k: string) => (k in o ? o[k] : null) });

describe('parseActivityEdit', () => {
  it('válido con nodo', () => expect(parseActivityEdit(form({ activity: A, name: '  Análisis ', duration: '3', node: N }))).toEqual({ ok: true, activityId: A, name: 'Análisis', duration: 3, nodeId: N, milestone: false, deadline: null }));
  it('sin nodo → null (quitar de la WBS)', () => expect(parseActivityEdit(form({ activity: A, name: 'x', duration: '0', node: '' }))).toMatchObject({ ok: true, nodeId: null, duration: 0 }));
  it('hito: ignora la duración escrita y fuerza 0', () => expect(parseActivityEdit(form({ activity: A, name: 'Hito', duration: '5', milestone: 'on' }))).toMatchObject({ ok: true, duration: 0, milestone: true }));
  it('fecha límite: solo se conserva en hitos', () => {
    expect(parseActivityEdit(form({ activity: A, name: 'H', duration: '0', deadline: '2026-12-15' }))).toMatchObject({ ok: true, deadline: '2026-12-15' });
    expect(parseActivityEdit(form({ activity: A, name: 'H', duration: '9', milestone: 'on', deadline: '2026-12-15' }))).toMatchObject({ ok: true, deadline: '2026-12-15', duration: 0 });
    expect(parseActivityEdit(form({ activity: A, name: 'T', duration: '3', deadline: '2026-12-15' }))).toMatchObject({ ok: true, deadline: null });
    expect(parseActivityEdit(form({ activity: A, name: 'H', duration: '0', deadline: '' }))).toMatchObject({ ok: true, deadline: null });
  });
  it('fecha límite inválida se rechaza', () => {
    for (const d of ['2026-02-30', '15/12/2026', 'mañana', '2026-13-01']) expect(parseActivityEdit(form({ activity: A, name: 'H', duration: '0', deadline: d }))).toEqual({ ok: false, error: 'invalid_value' });
  });
  it('rechaza id, nombre, duración y nodo inválidos', () => {
    for (const o of <Record<string, string>[]>[{ activity: 'x', name: 'a', duration: '1' }, { activity: A, name: '  ', duration: '1' }, { activity: A, name: 'a'.repeat(201), duration: '1' },
      { activity: A, name: 'a', duration: '' }, { activity: A, name: 'a', duration: '-1' }, { activity: A, name: 'a', duration: '1.5' }, { activity: A, name: 'a', duration: '36501' },
      { activity: A, name: 'a', duration: '1', node: 'zzz' }]) expect(parseActivityEdit(form(o))).toEqual({ ok: false, error: 'invalid_value' });
  });
});
