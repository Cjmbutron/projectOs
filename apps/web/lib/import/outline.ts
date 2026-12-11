import { MAX_CSV_BYTES, MAX_ROWS, norm, parseCsvText, parsePredecessors, type ImportError, type ImportRow } from '@/lib/import/csv';

/**
 * Importación con estructura WBS: cada fila trae un código de esquema («1.3.1.7») y un nombre.
 * La jerarquía sale del código; una fila con filas hijas es un grupo de la WBS y las demás son actividades.
 */
export interface OutlineGroup { key: string; parent: string | null; name: string }
export interface OutlineRow extends ImportRow { group: string | null }
export type OutlineResult =
  | { ok: true; groups: OutlineGroup[]; rows: OutlineRow[]; warnings: string[] }
  | { ok: false; errors: ImportError[] };

const CODE_RE = /^\d+(\.\d+)*\.?$/;
const CODE_HEADERS = new Set(['edt', 'wbs', 'eds', 'codigo', 'codigo edt', 'codigo wbs', 'esquema', 'wbs code', 'numero de esquema']);
const NAME_HEADERS = new Set(['nombre', 'actividad', 'tarea', 'name', 'nombre de tarea', 'nombre de la tarea', 'task name']);
const DUR_HEADERS = new Set(['duracion', 'dias', 'duration']);
const PRED_HEADERS = new Set(['predecesoras', 'predecesora', 'predecessors']);
const TYPE_HEADERS = new Set(['tipo', 'type']);
const ID_HEADERS = new Set(['id']);
/** Títulos que suelen ser grupos aunque no tengan filas hijas: se avisa, no se decide por la persona. */
const GROUPISH = /^(frente|fase|etapa|paquete|m[oó]dulo|entregable)\b/i;
const MILESTONE_NAME = /^fin\b/i;
export const DEFAULT_DURATION = 1;

type Col = 'code' | 'name' | 'duration' | 'pred' | 'type' | 'id';

/** ¿La tabla es un esquema numerado? Con encabezado (columna EDT/WBS/código) o, sin él, si empieza con un código. */
export function isOutlineTable(table: string[][]): boolean {
  if (table.length === 0) return false;
  if (table[0].some((h) => CODE_HEADERS.has(norm(h)))) return true;
  return table[0].length >= 2 && CODE_RE.test(table[0][0].trim());
}

/** «1.1FS +5», «1.1 FS + 5» → «1.1FS+5»: Excel y MS Project suelen dejar espacios alrededor del tipo y del desfase. */
const normalizePreds = (s: string) => s.replace(/\s+(?=(?:FS|SS|FF|SF)\b|[+-]\s*\d)/gi, '').replace(/([+-])\s+(?=\d)/g, '$1');
const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
const parseDuration = (raw: string): number | null => {
  const m = /^(\d{1,5})(\s*(d|dia|dias|día|días|day|days))?$/i.exec(raw.trim());
  return m && Number(m[1]) <= 36500 ? Number(m[1]) : null;
};

export function parseOutline(table: string[][]): OutlineResult {
  const fail = (line: number, message: string): OutlineResult => ({ ok: false, errors: [{ line, message }] });
  const header = table[0].some((h) => CODE_HEADERS.has(norm(h)));
  const cols: Partial<Record<Col, number>> = {};
  if (header) {
    table[0].forEach((h, i) => {
      const n = norm(h);
      const k: Col | undefined = CODE_HEADERS.has(n) ? 'code' : NAME_HEADERS.has(n) ? 'name' : DUR_HEADERS.has(n) ? 'duration' : PRED_HEADERS.has(n) ? 'pred' : TYPE_HEADERS.has(n) ? 'type' : ID_HEADERS.has(n) ? 'id' : undefined;
      if (k && cols[k] === undefined) cols[k] = i;
    });
    if (cols.name === undefined) return fail(1, 'Falta la columna «nombre».');
  } else {
    // Sin encabezado: código, nombre y, si hay, duración, predecesoras y tipo
    const width = Math.max(...table.map((r) => r.length));
    Object.assign(cols, { code: 0, name: 1 }, width > 2 ? { duration: 2 } : {}, width > 3 ? { pred: 3 } : {}, width > 4 ? { type: 4 } : {});
  }
  const data = header ? table.slice(1) : table;
  if (data.length === 0) return fail(0, 'El archivo no tiene filas.');
  if (data.length > MAX_ROWS) return fail(0, `Máximo ${MAX_ROWS} filas por archivo.`);
  const lineOf = (k: number) => k + (header ? 2 : 1);

  interface Raw { line: number; code: string; name: string; id: string; durRaw: string; dur: number | null; predRaw: string; type: 'group' | 'activity' | 'milestone' | null }
  const errors: ImportError[] = [];
  const raws: Raw[] = [];
  const byCode = new Map<string, number>();
  data.forEach((cells, k) => {
    const line = lineOf(k);
    const get = (c?: number) => (c === undefined ? '' : (cells[c] ?? '').trim());
    const code = get(cols.code).replace(/\.$/, '');
    const name = clean(get(cols.name));
    const durRaw = get(cols.duration);
    const typeRaw = norm(get(cols.type));
    let type: Raw['type'] = null;
    if (!CODE_RE.test(code)) errors.push({ line, message: `código «${code}» inválido (use números separados por puntos, por ejemplo 1.3.2).` });
    else if (byCode.has(code)) errors.push({ line, message: `código repetido «${code}».` });
    else byCode.set(code, raws.length);
    if (!name || name.length > 200) errors.push({ line, message: 'nombre vacío o de más de 200 caracteres.' });
    const dur = durRaw === '' ? null : parseDuration(durRaw);
    if (durRaw !== '' && dur === null) errors.push({ line, message: `duración inválida «${durRaw}» (entero de 0 a 36500).` });
    if (typeRaw) {
      if (['grupo', 'resumen', 'summary', 'group'].includes(typeRaw)) type = 'group';
      else if (['actividad', 'tarea', 'task', 'activity'].includes(typeRaw)) type = 'activity';
      else if (['hito', 'milestone'].includes(typeRaw)) type = 'milestone';
      else errors.push({ line, message: `tipo «${get(cols.type)}» inválido (grupo, actividad o hito).` });
    }
    raws.push({ line, code, name, id: get(cols.id), durRaw, dur, predRaw: get(cols.pred), type });
  });
  if (errors.length) return { ok: false, errors: errors.slice(0, 50) };

  // Padre = el código más largo que sea prefijo del propio y exista en el archivo
  const parentIdx = raws.map((r) => {
    const seg = r.code.split('.');
    for (let n = seg.length - 1; n >= 1; n--) {
      const idx = byCode.get(seg.slice(0, n).join('.'));
      if (idx !== undefined) return idx;
    }
    return -1;
  });
  const hasChildren = new Set(parentIdx.filter((p) => p >= 0));
  const warnings: string[] = [];
  const orphans = raws.filter((r, i) => parentIdx[i] === -1 && r.code.includes('.')).length;
  if (orphans > 0) warnings.push(`${orphans} fila(s) cuelgan de un código superior que no está en el archivo; quedaron en el nivel principal.`);

  const isGroup = raws.map((r, i) => hasChildren.has(i) || r.type === 'group');
  raws.forEach((r, i) => {
    if (hasChildren.has(i) && (r.type === 'activity' || r.type === 'milestone')) errors.push({ line: r.line, message: `«${r.code}» tiene filas hijas, no puede ser ${r.type === 'milestone' ? 'un hito' : 'una actividad'}.` });
    if (r.type === 'milestone' && r.dur !== null && r.dur !== 0) errors.push({ line: r.line, message: 'un hito debe tener duración 0.' });
  });

  const refOf = (i: number) => (cols.id !== undefined && raws[i].id ? raws[i].id : raws[i].code);
  const seenRef = new Set<string>();
  const groupRefs = new Set<string>();
  raws.forEach((r, i) => {
    const ref = refOf(i);
    if (ref.length > 64) errors.push({ line: r.line, message: 'id demasiado largo.' });
    if (seenRef.has(ref)) errors.push({ line: r.line, message: `id repetido «${ref}».` });
    seenRef.add(ref);
    if (isGroup[i]) groupRefs.add(ref);
  });

  const groups: OutlineGroup[] = [];
  const rows: OutlineRow[] = [];
  const rowIdxByRaw = new Map<number, number>();
  const specs: { i: number; preds: ImportRow['predecessors'] }[] = [];
  let ignored = 0, defaults = 0, inferredMilestones = 0;
  const doubtful: string[] = [];
  raws.forEach((r, i) => {
    const parentKey = parentIdx[i] >= 0 ? raws[parentIdx[i]].code : null;
    const p = parsePredecessors(normalizePreds(r.predRaw));
    if (!p.ok) { errors.push({ line: r.line, message: p.message + '.' }); return; }
    specs.push({ i, preds: p.value });
    if (isGroup[i]) {
      groups.push({ key: r.code, parent: parentKey, name: r.name });
      if (r.dur !== null) ignored++;
      return;
    }
    let duration: number;
    if (r.dur !== null) duration = r.dur;
    else if (r.type === 'milestone' || (r.type === null && MILESTONE_NAME.test(r.name))) { duration = 0; if (r.type === null) inferredMilestones++; }
    else {
      duration = DEFAULT_DURATION; defaults++;
      if (r.type === null && GROUPISH.test(r.name)) doubtful.push(r.code);
    }
    rowIdxByRaw.set(i, rows.length);
    rows.push({ ref: refOf(i), name: r.name, duration, group: parentKey, predecessors: [] });
  });

  // Predecesoras. Un grupo como predecesora (o con predecesoras) se aplica a cada una de sus actividades,
  // igual que en la pantalla del proyecto: una dependencia por actividad del grupo.
  const refIndex = new Map(raws.map((_r, i) => [refOf(i), i]));
  const leavesOf = new Map<number, number[]>();
  for (const j of rowIdxByRaw.keys()) {
    for (let a = parentIdx[j]; a >= 0; a = parentIdx[a]) leavesOf.set(a, [...(leavesOf.get(a) ?? []), j]);
  }
  const MAX_DEPS = 5000;
  let totalDeps = 0, expanded = 0, emptyGroups = 0, tooMany = false;
  const seenPair = new Set<string>();
  for (const { i, preds } of specs) {
    if (tooMany) break;
    const succs = isGroup[i] ? leavesOf.get(i) ?? [] : [i];
    for (const p of preds) {
      const pi = refIndex.get(p.ref);
      if (pi === undefined) { errors.push({ line: raws[i].line, message: `la predecesora «${p.ref}» no existe en el archivo.` }); continue; }
      if (pi === i) { errors.push({ line: raws[i].line, message: `«${raws[i].code}» no puede depender de sí misma.` }); continue; }
      const sources = isGroup[pi] ? leavesOf.get(pi) ?? [] : [pi];
      const viaGroup = isGroup[pi] || isGroup[i];
      if (viaGroup && (sources.length === 0 || succs.length === 0)) emptyGroups++;
      const srcSet = new Set(sources);
      if (succs.some((x) => srcSet.has(x))) { errors.push({ line: raws[i].line, message: `«${raws[i].code}» y su predecesora «${p.ref}» comparten actividades: un grupo no puede depender de uno de sus propios elementos.` }); continue; }
      for (const sx of succs) for (const px of sources) {
        const key = `${px}|${sx}`;
        if (seenPair.has(key)) continue;
        seenPair.add(key);
        rows[rowIdxByRaw.get(sx)!].predecessors.push({ ref: refOf(px), type: p.type, lag: p.lag });
        totalDeps++;
        if (viaGroup) expanded++;
        if (totalDeps > MAX_DEPS) { tooMany = true; break; }
      }
      if (tooMany) break;
    }
  }
  if (tooMany) errors.push({ line: 0, message: `El archivo genera más de ${MAX_DEPS} dependencias (los grupos como predecesoras se aplican a cada actividad). Usa actividades concretas.` });
  if (errors.length) return { ok: false, errors: errors.slice(0, 50) };

  if (defaults > 0) warnings.push(`${defaults} actividad(es) sin duración quedaron con ${DEFAULT_DURATION} día; ajústalas en la lista del proyecto o agrega una columna «duracion».`);
  if (inferredMilestones > 0) warnings.push(`${inferredMilestones} fila(s) que empiezan con «Fin» se cargaron como hitos (duración 0).`);
  if (doubtful.length > 0) warnings.push(`Podrían ser grupos sin actividades, pero se cargaron como actividades: ${doubtful.slice(0, 8).join(', ')}${doubtful.length > 8 ? '…' : ''}. Si son grupos, agrega una columna «tipo» con «grupo» en esas filas.`);
  if (expanded > 0) warnings.push(`Se crearon ${expanded} dependencia(s) a partir de grupos: un grupo como predecesora o con predecesoras se aplica a cada una de sus actividades.`);
  if (emptyGroups > 0) warnings.push(`${emptyGroups} dependencia(s) con grupos sin actividades no generaron nada.`);
  if (ignored > 0) warnings.push(`Se ignoró la duración de ${ignored} grupo(s): solo las actividades llevan fechas.`);

  // Padres antes que hijos (el archivo puede venir desordenado); el orden entre hermanos es el del archivo
  const depth = new Map<string, number>();
  const parentOfKey = new Map(groups.map((g) => [g.key, g.parent]));
  const depthOf = (k: string): number => { const c = depth.get(k); if (c !== undefined) return c; const p = parentOfKey.get(k) ?? null; const d = p === null ? 0 : depthOf(p) + 1; depth.set(k, d); return d; };
  const ordered = groups.map((g, i) => ({ g, i, d: depthOf(g.key) })).sort((a, b) => a.d - b.d || a.i - b.i).map((x) => x.g);
  return { ok: true, groups: ordered, rows, warnings };
}

export function parseOutlineCsv(csv: string): OutlineResult | null {
  if (csv.length > MAX_CSV_BYTES) return { ok: false, errors: [{ line: 0, message: 'El archivo supera 1 MB.' }] };
  const table = parseCsvText(csv);
  if (!Array.isArray(table)) return { ok: false, errors: [{ line: 0, message: table.error }] };
  return isOutlineTable(table) ? parseOutline(table) : null;
}
