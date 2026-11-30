import { UUID_RE } from '@/lib/http';
import { predecessorCandidates, successorCandidates, type Act, type Dep } from '@/lib/schedule/dep-candidates';

export interface WbsNode { id: string; code: string; name: string; parent_id: string | null }
export interface ActInNode extends Act { wbs_node_id: string | null }

/** «node:<uuid>» → uuid del nodo; null si no es un valor de grupo. */
export function parseNodeValue(v: unknown): string | null {
  const m = /^node:(.+)$/.exec(String(v ?? ''));
  return m && UUID_RE.test(m[1]) ? m[1] : null;
}

/** Ids del nodo y de todos sus descendientes (con tope contra ciclos de padres). */
export function subtreeIds(nodes: readonly WbsNode[], rootId: string): Set<string> {
  const out = new Set<string>([rootId]);
  for (let changed = true, i = 0; changed && i < 64; i++) {
    changed = false;
    for (const n of nodes) if (n.parent_id && out.has(n.parent_id) && !out.has(n.id)) { out.add(n.id); changed = true; }
  }
  return out;
}

export interface GroupExpansion { ids: string[]; skipped: number }

/**
 * Actividades de un grupo de la WBS (y sus subgrupos) que pueden relacionarse con `open`.
 * dir 'pred': el grupo es predecesor de `open`; dir 'succ': el grupo es sucesor. Se omiten las ya relacionadas,
 * las que crearían un ciclo y la propia `open`; `skipped` cuenta las omitidas.
 */
export function expandGroup(dir: 'pred' | 'succ', open: string, nodeId: string, nodes: readonly WbsNode[], acts: readonly ActInNode[], deps: Dep[]): GroupExpansion {
  const tree = subtreeIds(nodes, nodeId);
  const members = acts.filter((a) => a.id !== open && a.wbs_node_id !== null && tree.has(a.wbs_node_id));
  const ok = new Set((dir === 'pred' ? predecessorCandidates : successorCandidates)(members, deps, open).map((a) => a.id));
  return { ids: members.filter((a) => ok.has(a.id)).map((a) => a.id), skipped: members.length - ok.size };
}

/** Grupos que ofrecer en el selector: los que tienen al menos una actividad relacionable, en orden de código. */
export function groupChoices(dir: 'pred' | 'succ', open: string, nodes: readonly WbsNode[], acts: readonly ActInNode[], deps: Dep[], cmp: (a: string, b: string) => number) {
  return [...nodes].sort((a, b) => cmp(a.code, b.code))
    .map((n) => ({ node: n, ...expandGroup(dir, open, n.id, nodes, acts, deps) }))
    .filter((g) => g.ids.length > 0);
}
