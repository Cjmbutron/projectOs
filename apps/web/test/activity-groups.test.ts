import { describe, expect, it } from 'vitest';
import { compareCodes, groupActivities, sortByDate } from '@/lib/activity-groups';

const a = (id: string, node: string | null, s: string | null, f: string | null = s) => ({ id, wbs_node_id: node, early_start: s, early_finish: f });

describe('compareCodes', () => {
  it('compara segmento a segmento como número', () => {
    expect(['1.10', '1.2', '1', '2', '1.2.1', '1.9'].sort(compareCodes)).toEqual(['1', '1.2', '1.2.1', '1.9', '1.10', '2']);
  });
  it('códigos no numéricos al final', () => expect(['?', '1', '10'].sort(compareCodes)).toEqual(['1', '10', '?']));
  it('iguales → 0', () => expect(compareCodes('1.2', '1.2')).toBe(0));
});

describe('sortByDate', () => {
  it('por inicio, luego fin, luego orden original; sin fechas al final', () => {
    const r = sortByDate([a('sin', null, null), a('c', null, '2026-11-25', '2026-11-30'), a('a', null, '2026-11-23'), a('b', null, '2026-11-25', '2026-11-26'), a('d', null, '2026-11-25', '2026-11-26')]);
    expect(r.map((x) => x.id)).toEqual(['a', 'b', 'd', 'c', 'sin']);
  });
  it('no modifica el arreglo original', () => {
    const src = [a('x', null, '2026-12-01'), a('y', null, '2026-11-01')];
    sortByDate(src);
    expect(src[0].id).toBe('x');
  });
});

describe('groupActivities', () => {
  const nodes = [{ id: 'n10', code: '1.10', name: 'Diez' }, { id: 'n2', code: '1.2', name: 'Dos' }, { id: 'n1', code: '1', name: 'Uno' }];
  it('un grupo por nodo con actividades, en orden de código, y «sin grupo» al final', () => {
    const g = groupActivities([a('a1', 'n10', '2026-11-23'), a('a2', null, '2026-11-20'), a('a3', 'n2', '2026-11-25'), a('a4', 'n2', '2026-11-24'), a('a5', 'nX', '2026-11-22')], nodes);
    expect(g.map((x) => x.key)).toEqual(['n2', 'n10', 'none']);
    expect(g[0].items.map((x) => x.id)).toEqual(['a4', 'a3']);
    expect(g[2]).toMatchObject({ nodeId: null, code: null, name: 'Sin grupo de la WBS' });
    expect(g[2].items.map((x) => x.id)).toEqual(['a2', 'a5']); // un nodo desconocido cuenta como sin grupo
  });
  it('sin actividades sin grupo no hay grupo «sin grupo»', () => expect(groupActivities([a('a', 'n1', null)], nodes).map((x) => x.key)).toEqual(['n1']));
  it('sin actividades, sin grupos', () => expect(groupActivities([], nodes)).toEqual([]));
  it('mismo código: por nombre', () => {
    const g = groupActivities([a('p', 'b', null), a('q', 'a', null)], [{ id: 'a', code: '1', name: 'Zeta' }, { id: 'b', code: '1', name: 'Alfa' }]);
    expect(g.map((x) => x.name)).toEqual(['Alfa', 'Zeta']);
  });
});

import { buildOutline } from '@/lib/activity-groups';
describe('buildOutline', () => {
  const nodes = [
    { id: 'n2', code: '2', name: 'Fase 2', parent_id: null }, { id: 'n21', code: '2.1', name: 'Diseño', parent_id: 'n2' },
    { id: 'n22', code: '2.2', name: 'Pruebas', parent_id: 'n2' }, { id: 'n1', code: '1', name: 'Fase 1', parent_id: null },
    { id: 'n211', code: '2.1.1', name: 'Detalle', parent_id: 'n21' }, { id: 'vacio', code: '3', name: 'Vacía', parent_id: null },
  ];
  it('muestra el padre «2» aunque solo haya actividades en «2.1»', () => {
    const r = buildOutline([a('x', 'n21', '2026-11-25')], nodes);
    expect(r.map((e) => [e.code, e.depth, e.items.length, e.all.length])).toEqual([['2', 0, 0, 1], ['2.1', 1, 1, 1]]);
  });
  it('totales del padre incluyen descendientes; orden por código; nodos sin actividades no aparecen', () => {
    const r = buildOutline([a('p', 'n22', '2026-12-01'), a('q', 'n211', '2026-11-30'), a('r', 'n1', '2026-11-20'), a('s', null, null), a('t', 'n2', '2026-11-10')], nodes);
    expect(r.map((e) => e.code)).toEqual(['1', '2', '2.1', '2.1.1', '2.2', null]);
    const e2 = r.find((e) => e.code === '2')!;
    expect(e2.items.map((x) => x.id)).toEqual(['t']);
    expect(e2.all.map((x) => x.id).sort()).toEqual(['p', 'q', 't']);
    expect(r.find((e) => e.code === '2.1.1')!.depth).toBe(2);
    expect(r[r.length - 1]).toMatchObject({ key: 'none', depth: 0 });
  });
  it('no se cuelga con un ciclo de padres', () => {
    const cyc = [{ id: 'a', code: '1', name: 'A', parent_id: 'b' }, { id: 'b', code: '2', name: 'B', parent_id: 'a' }];
    expect(buildOutline([a('x', 'a', null)], cyc).length).toBeGreaterThan(0);
  });
  it('sin actividades: vacío', () => expect(buildOutline([], nodes)).toEqual([]));
});
