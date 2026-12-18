/**
 * Exportación del cronograma a CSV con el mismo formato que la importación con WBS (columnas edt;nombre;duracion;
 * predecesoras;tipo) más columnas informativas que la importación ignora (inicio, fin, avance, holgura, critica).
 * Separador «;» y BOM para que Excel en español lo abra en columnas. Puro: no toca la base de datos.
 */
export interface ExpNode { id: string; code: string; name: string; parent_id: string | null }
export interface ExpActivity {
  id: string; name: string; duration: number | string | null; early_start: string | null; early_finish: string | null;
  total_float: number | string | null; is_critical: boolean | null; wbs_node_id: string | null; percent_complete: number | string | null;
}
export interface ExpDependency { predecessor_id: string; successor_id: string; type: string; lag: number | string | null }

export const EXPORT_HEADER = ['edt', 'nombre', 'duracion', 'predecesoras', 'tipo', 'inicio', 'fin', 'avance', 'holgura', 'critica'];

const segs = (c: string) => c.split('.').map((x) => Number(x) || 0);
const byCode = (a: ExpNode, b: ExpNode) => {
  const x = segs(a.code), y = segs(b.code);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? -1) !== (y[i] ?? -1)) return (x[i] ?? -1) - (y[i] ?? -1);
  return 0;
};

/** Celda CSV: comillas si hace falta, y una comilla simple delante si Excel la leería como fórmula. */
export function cell(value: string | number | null | undefined, text = false): string {
  let s = value === null || value === undefined ? '' : String(value);
  if (text && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const lagText = (lag: number) => (lag === 0 ? '' : lag > 0 ? `+${lag}` : String(lag));
/** «1.1.1» (FS sin desfase), «1.1.1SS+2», «1.1.1FS-1». */
export function predText(code: string, type: string, lag: number): string {
  return type === 'FS' && lag === 0 ? code : `${code}${type}${lagText(lag)}`;
}

export function buildScheduleCsv(nodes: ExpNode[], activities: ExpActivity[], deps: ExpDependency[]): string {
  const kids = new Map<string | null, ExpNode[]>();
  const known = new Set(nodes.map((n) => n.id));
  for (const n of nodes) {
    const p = n.parent_id && known.has(n.parent_id) ? n.parent_id : null;
    kids.set(p, [...(kids.get(p) ?? []), n]);
  }
  for (const l of kids.values()) l.sort(byCode);
  const actsBy = new Map<string | null, ExpActivity[]>();
  for (const a of activities) {
    const k = a.wbs_node_id && known.has(a.wbs_node_id) ? a.wbs_node_id : null;
    actsBy.set(k, [...(actsBy.get(k) ?? []), a]);
  }
  // Las actividades no tienen código propio: se numeran a continuación de los subgrupos de su grupo (o de la raíz)
  const code = new Map<string, string>();
  const lines: ({ kind: 'node'; n: ExpNode } | { kind: 'act'; a: ExpActivity })[] = [];
  const nextIndex = (parent: string | null, parentCode: string) => {
    const used = (kids.get(parent) ?? []).map((c) => segs(c.code).at(-1) ?? 0);
    return { start: (used.length ? Math.max(...used) : 0) + 1, prefix: parentCode ? `${parentCode}.` : '' };
  };
  const walk = (parent: string | null, parentCode: string) => {
    for (const n of kids.get(parent) ?? []) { lines.push({ kind: 'node', n }); walk(n.id, n.code); }
    const { start, prefix } = nextIndex(parent, parentCode);
    (actsBy.get(parent) ?? []).forEach((a, i) => { code.set(a.id, `${prefix}${start + i}`); lines.push({ kind: 'act', a }); });
  };
  walk(null, '');

  const predsOf = new Map<string, string[]>();
  for (const d of deps) {
    const pc = code.get(d.predecessor_id);
    if (!pc) continue;
    predsOf.set(d.successor_id, [...(predsOf.get(d.successor_id) ?? []), predText(pc, d.type, Number(d.lag ?? 0))]);
  }
  const hasContent = (n: ExpNode): boolean => (actsBy.get(n.id)?.length ?? 0) > 0 || (kids.get(n.id) ?? []).length > 0;

  const out = [EXPORT_HEADER.join(';')];
  for (const l of lines) {
    if (l.kind === 'node') {
      out.push([cell(l.n.code), cell(l.n.name, true), '', '', hasContent(l.n) ? '' : 'grupo', '', '', '', '', ''].join(';'));
    } else {
      const a = l.a;
      const dur = Number(a.duration ?? 0);
      out.push([
        cell(code.get(a.id)), cell(a.name, true), cell(dur), cell((predsOf.get(a.id) ?? []).join('|')), dur === 0 ? 'hito' : '',
        cell(a.early_start), cell(a.early_finish), cell(Number(a.percent_complete ?? 0)),
        a.total_float === null || a.total_float === undefined ? '' : cell(Number(a.total_float)), a.is_critical ? 'sí' : '',
      ].join(';'));
    }
  }
  return '﻿' + out.join('\r\n') + '\r\n';
}

export const exportFileName = (code: string) => `${code.replace(/[^A-Za-z0-9._-]/g, '_')}-cronograma.csv`;
