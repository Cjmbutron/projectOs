import { describe, expect, it } from 'vitest';
import { compareCodes } from '@/lib/activity-groups';
import type { Dep } from '@/lib/schedule/dep-candidates';
import { expandGroup, groupChoices, parseNodeValue, subtreeIds, type ActInNode, type WbsNode } from '@/lib/schedule/group-deps';

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const nodes: WbsNode[] = [
  { id: U(1), code: '1', name: 'Uno', parent_id: null }, { id: U(2), code: '2', name: 'Dos', parent_id: null },
  { id: U(21), code: '2.1', name: 'Dos.uno', parent_id: U(2) }, { id: U(3), code: '3', name: 'Vacío', parent_id: null },
];
const act = (n: number, node: number | null): ActInNode => ({ id: U(100 + n), name: `A${n}`, wbs_node_id: node === null ? null : U(node) });
const acts = [act(1, 1), act(2, 2), act(3, 21), act(4, 21), act(5, null)];
const dep = (p: number, s: number): Dep => ({ id: `d${p}${s}`, predecessor_id: U(100 + p), successor_id: U(100 + s), type: 'FS', lag: 0 });

describe('parseNodeValue', () => {
  it('acepta node:<uuid>', () => expect(parseNodeValue(`node:${U(2)}`)).toBe(U(2)));
  it('rechaza lo demás', () => { for (const v of [U(2), 'node:x', 'node:', null, undefined, `nodo:${U(2)}`]) expect(parseNodeValue(v)).toBeNull(); });
});
describe('subtreeIds', () => {
  it('incluye al nodo y sus descendientes', () => expect([...subtreeIds(nodes, U(2))].sort()).toEqual([U(2), U(21)].sort()));
  it('un ciclo no cuelga', () => expect(subtreeIds([{ id: 'a', code: '1', name: '', parent_id: 'b' }, { id: 'b', code: '2', name: '', parent_id: 'a' }], 'a').size).toBe(2));
});
describe('expandGroup', () => {
  it('grupo como predecesor: todas sus actividades, incluidas las de subgrupos', () => {
    expect(expandGroup('pred', U(105), U(2), nodes, acts, []).ids.sort()).toEqual([U(102), U(103), U(104)].sort());
  });
  it('excluye la propia actividad', () => {
    const r = expandGroup('pred', U(103), U(2), nodes, acts, []);
    expect(r.ids.sort()).toEqual([U(102), U(104)].sort());
  });
  it('omite las ya relacionadas y las que crearían ciclo', () => {
    // A2→A5 ya existe; A3 depende de A5 (A3 es sucesora de A5): como predecesora de A5 crearía ciclo
    const r = expandGroup('pred', U(105), U(2), nodes, acts, [dep(2, 5), dep(5, 3)]);
    expect(r.ids).toEqual([U(104)]);
    expect(r.skipped).toBe(2);
  });
  it('grupo como sucesor', () => {
    const r = expandGroup('succ', U(105), U(2), nodes, acts, [dep(3, 5)]); // A3 es predecesora de A5 → no puede ser sucesora
    expect(r.ids.sort()).toEqual([U(102), U(104)].sort());
    expect(r.skipped).toBe(1);
  });
  it('grupo vacío: nada', () => expect(expandGroup('pred', U(105), U(3), nodes, acts, [])).toEqual({ ids: [], skipped: 0 }));
});
describe('groupChoices', () => {
  it('solo grupos con actividades relacionables, por código', () => {
    expect(groupChoices('pred', U(105), nodes, acts, [], compareCodes).map((g) => g.node.code)).toEqual(['1', '2', '2.1']);
  });
});
