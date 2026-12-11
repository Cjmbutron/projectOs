import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseCsvText } from '@/lib/import/csv';
import { isOutlineTable, parseOutline, parseOutlineCsv } from '@/lib/import/outline';
import { handleImport, type ImportDeps } from '@/lib/import/import-handler';

const SAMPLE = readFileSync(new URL('./fixtures/esquema-ejemplo.txt', import.meta.url), 'utf8');
const good = (csv: string) => { const r = parseOutlineCsv(csv); if (!r || !r.ok) throw new Error('no es válido: ' + JSON.stringify(r)); return r; };
const bad = (csv: string) => { const r = parseOutlineCsv(csv); if (!r || r.ok) throw new Error('debía fallar'); return r.errors; };

describe('texto pegado desde Excel / MS Project (tabuladores)', () => {
  it('el delimitador tabulador gana aunque haya comas en los nombres', () => {
    const t = parseCsvText('1\tFase, uno\n1.1\tAnálisis');
    expect(t).toEqual([['1', 'Fase, uno'], ['1.1', 'Análisis']]);
  });
  it('los CSV de siempre siguen leyéndose igual', () => {
    expect(parseCsvText('id;nombre\n1;A')).toEqual([['id', 'nombre'], ['1', 'A']]);
    expect(parseCsvText('id,nombre\n1,A')).toEqual([['id', 'nombre'], ['1', 'A']]);
  });
});

describe('detección del esquema', () => {
  it('con encabezado EDT/WBS/código', () => {
    for (const h of ['edt', 'WBS', 'Código', 'código EDT']) expect(isOutlineTable([[h, 'nombre'], ['1', 'A']])).toBe(true);
  });
  it('sin encabezado, si la primera celda es un código y hay nombre', () => {
    expect(isOutlineTable([['1.2', 'A']])).toBe(true);
    expect(isOutlineTable([['1.2']])).toBe(false);
  });
  it('la plantilla de actividades de siempre NO es un esquema', () => {
    expect(isOutlineTable([['id', 'nombre', 'duracion', 'predecesoras'], ['1', 'A', '1', '']])).toBe(false);
    expect(parseOutlineCsv('id,nombre,duracion\n1,A,2')).toBeNull();
  });
});

describe('tu estructura real (72 filas)', () => {
  const r = good(SAMPLE);
  it('13 grupos y 59 actividades', () => { expect(r.groups).toHaveLength(13); expect(r.rows).toHaveLength(59); });
  it('la jerarquía sale de los códigos', () => {
    const g = (k: string) => r.groups.find((x) => x.key === k)!;
    expect(g('1')).toMatchObject({ parent: null, name: 'Fase 2: SBO, Gestor Documental y RPAs' });
    expect(g('1.3.1.7.3')).toMatchObject({ parent: '1.3.1.7', name: 'RPA SISE - COFIN pago de comisiones Agentes y Brokers AS-IS' });
    expect(g('1.5.1.2.3').parent).toBe('1.5.1.2');
  });
  it('los nombres se limpian (espacios al inicio y al final)', () => {
    expect(r.groups.find((x) => x.key === '1.3.1.1')!.name).toBe('Frente SBO');
    expect(r.rows.find((x) => x.ref === '1.3.1.1.4')!.name).toBe('Preparación de la matriz alcance ACB');
  });
  it('cada actividad cuelga de su grupo inmediato, en el orden del archivo', () => {
    expect(r.rows.filter((x) => x.group === '1.1').map((x) => x.ref)).toEqual(['1.1.1', '1.1.2', '1.1.3']);
    expect(r.rows.find((x) => x.ref === '1.5.1.2.1')!.group).toBe('1.5.1.2');
    expect(r.rows.find((x) => x.ref === '1.3.1.7.3.2')!.group).toBe('1.3.1.7.3');
  });
  it('las seis filas «Fin…» son hitos; el resto dura 1 día', () => {
    const fin = r.rows.filter((x) => x.duration === 0).map((x) => x.ref);
    expect(fin).toEqual(['1.2', '1.3.1.2', '1.3.1.4', '1.3.1.6', '1.3.1.8', '1.4']);
    expect(r.rows.filter((x) => x.duration === 1)).toHaveLength(53);
  });
  it('avisa de las dos filas dudosas, de los hitos y de las duraciones por defecto', () => {
    const w = r.warnings.join('\n');
    expect(w).toMatch(/1\.3\.1\.3, 1\.3\.1\.5/);
    expect(w).toMatch(/6 fila\(s\) que empiezan con «Fin»/);
    expect(w).toMatch(/53 actividad\(es\) sin duración/);
    expect(r.warnings).toHaveLength(3);
  });
  it('los padres van antes que los hijos', () => {
    const seen = new Set<string>();
    for (const g of r.groups) { if (g.parent) expect(seen.has(g.parent)).toBe(true); seen.add(g.key); }
  });
});

describe('columnas opcionales', () => {
  const csv = 'edt;nombre;duracion;predecesoras;tipo\n1;Fase;;;\n1.1;Análisis;5;;\n1.2;Diseño;3d;1.1;\n1.3;Frente vacío;;;grupo\n1.4;Hito de cierre;;1.2SS+1;hito';
  const r = good(csv);
  it('duración, predecesoras con tipo y desfase, y tipo explícito', () => {
    expect(r.rows.map((x) => [x.ref, x.duration])).toEqual([['1.1', 5], ['1.2', 3], ['1.4', 0]]);
    expect(r.rows[1].predecessors).toEqual([{ ref: '1.1', type: 'FS', lag: 0 }]);
    expect(r.rows[2].predecessors).toEqual([{ ref: '1.2', type: 'SS', lag: 1 }]);
    expect(r.groups.map((g) => g.key)).toEqual(['1', '1.3']);
  });
  it('«tipo» grupo evita el aviso de fila dudosa', () => {
    expect(good('edt;nombre;tipo\n1;Frente A;grupo\n2;Tarea;').warnings.join()).not.toMatch(/Podrían ser grupos/);
  });
  it('un grupo con duración: se ignora con aviso', () => {
    const x = good('edt;nombre;duracion\n1;Fase;40\n1.1;A;2');
    expect(x.groups).toHaveLength(1);
    expect(x.warnings.join()).toMatch(/Se ignoró la duración de 1 grupo/);
  });
  it('con columna «id», las predecesoras se refieren a esos id', () => {
    const x = good('id;edt;nombre;duracion;predecesoras\n10;1;Fase;;\n11;1.1;A;2;\n12;1.2;B;2;11');
    expect(x.rows.map((r) => r.ref)).toEqual(['11', '12']);
    expect(x.rows[1].predecessors[0].ref).toBe('11');
  });
  it('sin encabezado: código, nombre, duración y predecesoras por posición', () => {
    const x = good('1\tFase\n1.1\tA\t4\n1.2\tB\t2 días\t1.1');
    expect(x.rows.map((r) => r.duration)).toEqual([4, 2]);
  });
});

describe('estructura', () => {
  it('padres ausentes: cuelga del ancestro más cercano o queda en la raíz, con aviso', () => {
    const x = good('edt;nombre\n1.3;Etapa\n1.3.1;A\n1.3.2;B');
    expect(x.groups).toEqual([{ key: '1.3', parent: null, name: 'Etapa' }]);
    expect(x.rows.every((r) => r.group === '1.3')).toBe(true);
    expect(x.warnings.join()).toMatch(/1 fila\(s\) cuelgan de un código superior/);
    const y = good('edt;nombre\n1;Fase\n1.1.1;Nieto');
    expect(y.rows[0].group).toBe('1');
  });
  it('archivo desordenado: los grupos salen con el padre primero', () => {
    const x = good('edt;nombre\n1.1.1;A\n1.1;Medio\n1;Raíz');
    expect(x.groups.map((g) => g.key)).toEqual(['1', '1.1']);
    expect(x.groups[1].parent).toBe('1');
  });
  it('solo grupos explícitos y ninguna actividad es válido', () => {
    const x = good('edt;nombre;tipo\n1;Estructura;grupo');
    expect(x.rows).toHaveLength(0);
    expect(x.groups).toHaveLength(1);
  });
  it('código con punto final se acepta', () => { expect(good('edt;nombre\n1.;Fase\n1.1.;A').groups[0].key).toBe('1'); });
});

describe('errores (se reportan con su línea)', () => {
  it('código inválido, repetido y nombre vacío', () => {
    const e = bad('edt;nombre\nA;Algo\n1;X\n1;Y\n2;');
    expect(e.map((x) => x.line)).toEqual([2, 4, 5]);
    expect(e[0].message).toMatch(/código «A» inválido/);
    expect(e[1].message).toMatch(/repetido/);
  });
  it('duración y tipo inválidos', () => {
    expect(bad('edt;nombre;duracion\n1;A;x')[0].message).toMatch(/duración inválida/);
    expect(bad('edt;nombre;duracion\n1;A;36501')[0].message).toMatch(/duración inválida/);
    expect(bad('edt;nombre;tipo\n1;A;cosa')[0].message).toMatch(/tipo/);
  });
  it('un hito con duración distinta de 0, y una actividad con hijas', () => {
    expect(bad('edt;nombre;duracion;tipo\n1;A;3;hito')[0].message).toMatch(/duración 0/);
    expect(bad('edt;nombre;tipo\n1;A;actividad\n1.1;B;')[0].message).toMatch(/tiene filas hijas/);
  });
  it('predecesoras: inexistente, grupo, a sí misma y mal escrita', () => {
    expect(bad('edt;nombre;duracion;predecesoras\n1;A;1;9')[0].message).toMatch(/no existe/);
    expect(bad('edt;nombre;duracion;predecesoras\n1;G;;\n1.1;A;1;1')[0].message).toMatch(/comparten actividades/);
    expect(bad('edt;nombre;duracion;predecesoras\n1;A;1;1')[0].message).toMatch(/sí misma/);
    expect(bad('edt;nombre;duracion;predecesoras\n1;G;;1\n1.1;A;1;')[0].message).toMatch(/sí misma/);
    expect(bad('edt;nombre;duracion;predecesoras\n1;A;1;SS+')[0].line).toBe(2);
  });
  it('sin columna nombre, vacío, más de 1000 filas y más de 1 MB', () => {
    expect(bad('edt;otra\n1;x')[0].message).toMatch(/nombre/);
    expect(bad('edt;nombre')[0].message).toMatch(/no tiene filas/);
    expect(bad('edt;nombre\n' + Array.from({ length: 1001 }, (_, i) => `${i + 1};N`).join('\n'))[0].message).toMatch(/1000/);
    expect(bad('1\t' + 'x'.repeat(1_000_001))[0].message).toMatch(/1 MB/);
    expect(good('edt;nombre\n' + Array.from({ length: 1000 }, (_, i) => `${i + 1};N`).join('\n')).rows).toHaveLength(1000);
  });
  it('limita el número de errores devueltos', () => {
    expect(bad('edt;nombre\n' + Array.from({ length: 200 }, () => 'x;').join('\n')).length).toBeLessThanOrEqual(50);
  });
  it('parseOutline directo con tabla vacía de filas', () => { expect(parseOutline([['edt', 'nombre']]).ok).toBe(false); });
});

describe('handleImport con esquema', () => {
  const P = '11111111-1111-4111-8111-111111111111';
  const mk = (over: Partial<ImportDeps> = {}) => {
    const calls: unknown[][] = [];
    const deps: ImportDeps = {
      getUserId: async () => 'u',
      importRows: async () => { calls.push(['rows']); return { ok: true, activities: 1, dependencies: 0 }; },
      importOutline: async (...a) => { calls.push(['outline', ...a]); return { ok: true, activities: 59, dependencies: 0, groupsCreated: 13, groupsReused: 0 }; },
      ...over,
    };
    return { deps, calls };
  };
  it('un esquema va a import_outline con grupos y filas, y devuelve los avisos', async () => {
    const { deps, calls } = mk();
    const r = await handleImport(deps, P, { csv: SAMPLE });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ activities: 59, dependencies: 0, groups: 13, groupsReused: 0 });
    expect((r.body as { warnings: string[] }).warnings).toHaveLength(3);
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toBe('outline');
    expect((calls[0][2] as unknown[]).length).toBe(13);
  });
  it('una plantilla de actividades sigue yendo a import_activities', async () => {
    const { deps, calls } = mk();
    await handleImport(deps, P, { csv: 'id,nombre,duracion\n1,A,2' });
    expect(calls).toEqual([['rows']]);
  });
  it('esquema inválido → 422 y SIN llamar a la base', async () => {
    const { deps, calls } = mk();
    const r = await handleImport(deps, P, { csv: 'edt;nombre\nA;x' });
    expect(r.status).toBe(422);
    expect(calls).toEqual([]);
  });
  it('sin sesión → 401 antes de interpretar el archivo', async () => {
    const { deps, calls } = mk({ getUserId: async () => null });
    expect((await handleImport(deps, P, { csv: SAMPLE })).status).toBe(401);
    expect(calls).toEqual([]);
  });
  it('errores de la base: forbidden 403, ciclo 422, demasiado profundo 422, inválido 422, otro 500', async () => {
    const st = async (code: string, detail?: string) => (await handleImport(mk({ importOutline: async () => ({ ok: false, code, detail }) }).deps, P, { csv: SAMPLE }));
    expect((await st('forbidden')).status).toBe(403);
    expect((await st('dependency_cycle')).body).toEqual({ error: 'dependency_cycle' });
    expect(((await st('wbs_too_deep')).body as { errors: { message: string }[] }).errors[0].message).toMatch(/10 niveles/);
    expect(((await st('wbs_too_large')).body as { errors: { message: string }[] }).errors[0].message).toMatch(/5000/);
    expect(((await st('import_invalid', 'Fila 2: x')).body as { errors: { message: string }[] }).errors[0].message).toBe('Fila 2: x');
    expect((await st('other')).status).toBe(500);
  });
});

describe('grupos como predecesora o con predecesoras', () => {
  const EX = readFileSync(new URL('./fixtures/esquema-grupos.txt', import.meta.url), 'utf8');
  const r = good(EX);
  const preds = (ref: string) => r.rows.find((x) => x.ref === ref)!.predecessors.map((p) => `${p.ref}${p.type}${p.lag >= 0 ? '+' : ''}${p.lag}`);
  it('tu ejemplo: 5 grupos, 10 actividades (los espacios del inicio se limpian)', () => {
    expect(r.groups.map((g) => g.key)).toEqual(['1', '1.1', '1.2', '1.3', '1.1.1']);
    expect(r.rows).toHaveLength(10);
    expect(r.groups.find((g) => g.key === '1')!.name).toBe('ROLA: Salida en vivo SAP Business One PY EC');
    expect(r.rows.find((x) => x.ref === '1.3.3')!.group).toBe('1.3');
  });
  it('«1.1.1.1FS +5» (con espacio) se entiende como FS con 5 días de desfase', () => {
    expect(preds('1.1.1.2')).toEqual(['1.1.1.1FS+5']);
  });
  it('un grupo como predecesora: depende de cada actividad del grupo (incluidos subgrupos)', () => {
    expect(preds('1.2.1')).toEqual(['1.1.1.1FS+0', '1.1.1.2FS+0', '1.1.1.3FS+0', '1.1.1.4FS+0']);
  });
  it('conserva tipo y desfase del grupo: «1.2FS+14»', () => {
    expect(preds('1.3.1')).toEqual(['1.2.1FS+14', '1.2.2FS+14', '1.2.3FS+14']);
  });
  it('14 dependencias en total y un aviso de expansión', () => {
    expect(r.rows.reduce((n, x) => n + x.predecessors.length, 0)).toBe(14);
    expect(r.warnings).toEqual(['Se crearon 7 dependencia(s) a partir de grupos: un grupo como predecesora o con predecesoras se aplica a cada una de sus actividades.']);
  });
  it('un grupo CON predecesoras: todas sus actividades dependen de ella', () => {
    const x = good('edt;nombre;duracion;predecesoras;tipo\n1;Previa;2;;\n2;Grupo;;1SS+1;grupo\n2.1;A;1;;\n2.2;B;1;;');
    expect(x.rows.filter((q) => q.group === '2').map((q) => q.predecessors)).toEqual([[{ ref: '1', type: 'SS', lag: 1 }], [{ ref: '1', type: 'SS', lag: 1 }]]);
  });
  it('grupo contra grupo: producto de sus actividades, sin repetir pares', () => {
    const x = good('edt;nombre;duracion;predecesoras\n1;G1;;\n1.1;A;1;\n1.2;B;1;\n2;G2;;1\n2.1;C;1;\n2.2;D;1;');
    expect(x.rows.map((q) => q.predecessors.length)).toEqual([0, 0, 2, 2]);
    const y = good('edt;nombre;duracion;predecesoras\n1;G1;;\n1.1;A;1;\n2;B;1;1|1.1');
    expect(y.rows.find((q) => q.ref === '2')!.predecessors).toHaveLength(1);
  });
  it('un grupo no puede depender de uno de sus propios elementos', () => {
    expect(bad('edt;nombre;duracion;predecesoras\n1;G;;\n1.1;A;1;\n1.2;B;1;1')[0].message).toMatch(/comparten actividades/);
    expect(bad('edt;nombre;duracion;predecesoras\n1;G;;1.1\n1.1;A;1;')[0].message).toMatch(/comparten actividades/);
  });
  it('grupos sin actividades no generan dependencias, con aviso', () => {
    const x = good('edt;nombre;duracion;predecesoras;tipo\n1;Vacío;;;grupo\n2;A;1;1;');
    expect(x.rows[0].predecessors).toEqual([]);
    expect(x.warnings.join()).toMatch(/1 dependencia\(s\) con grupos sin actividades/);
  });
  it('tope de dependencias generadas', () => {
    const a = Array.from({ length: 80 }, (_, i) => `1.${i + 1};A${i};1;;`).join('\n');
    const b = Array.from({ length: 80 }, (_, i) => `2.${i + 1};B${i};1;;`).join('\n');
    const c = Array.from({ length: 80 }, (_, i) => `3.${i + 1};C${i};1;;`).join('\n');
    const e = bad(`edt;nombre;duracion;predecesoras;tipo\n1;G1;;;\n${a}\n2;G2;;1;\n${b}\n3;G3;;2|1;\n${c}`);
    expect(e.some((x) => /más de 5000 dependencias/.test(x.message))).toBe(true);
  });
  it('espacios alrededor de tipo y desfase en cualquier combinación', () => {
    const w = (pr: string) => good(`edt;nombre;duracion;predecesoras\n1;A;1;\n2;B;1;${pr}`).rows[1].predecessors[0];
    expect(w('1 FS + 5')).toEqual({ ref: '1', type: 'FS', lag: 5 });
    expect(w('1SS -2')).toEqual({ ref: '1', type: 'SS', lag: -2 });
    expect(w('1')).toEqual({ ref: '1', type: 'FS', lag: 0 });
  });
});
