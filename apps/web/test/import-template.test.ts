import { describe, expect, it } from 'vitest';
import { parseActivitiesCsv } from '../lib/import/csv';
import { ACTIVITIES_TEMPLATE, OUTLINE_TEMPLATE, OUTLINE_TEMPLATE_NAME } from '../lib/import/template';
import { parseOutlineCsv } from '../lib/import/outline';
import { GET } from '../app/api/plantillas/actividades/route';
import { GET as GET_OUTLINE } from '../app/api/plantillas/esquema/route';

describe('plantilla de actividades', () => {
  it('se importa sin errores tal como se descarga', () => {
    const r = parseActivitiesCsv(ACTIVITIES_TEMPLATE);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.rows).toHaveLength(5);
      expect(r.rows[3].predecessors).toEqual([{ ref: '3', type: 'FS', lag: 0 }, { ref: '2', type: 'SS', lag: 2 }]);
      expect(r.rows[4].duration).toBe(0);
    }
  });
  it('la ruta la entrega como descarga CSV', async () => {
    const res = GET();
    expect(res.headers.get('content-type')).toContain('text/csv');
    expect(res.headers.get('content-disposition')).toContain('plantilla-actividades.csv');
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]); // BOM para Excel
    expect(new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes)).toBe(ACTIVITIES_TEMPLATE);
  });
});

describe('plantilla con estructura WBS', () => {
  it('se importa sin errores ni avisos tal como se descarga', () => {
    const r = parseOutlineCsv(OUTLINE_TEMPLATE);
    expect(r && r.ok).toBe(true);
    if (r && r.ok) {
      expect(r.groups.map((g) => g.key)).toEqual(['1', '1.1', '1.3', '1.3.1', '1.3.2']);
      expect(r.rows.map((x) => [x.ref, x.duration, x.group])).toEqual([
        ['1.1.1', 1, '1.1'], ['1.1.2', 3, '1.1'], ['1.2', 0, '1'], ['1.3.1.1', 3, '1.3.1'], ['1.3.1.2', 5, '1.3.1'], ['1.4', 0, '1']]);
      expect(r.rows[1].predecessors).toEqual([{ ref: '1.1.1', type: 'FS', lag: 0 }]);
      expect(r.rows[4].predecessors).toEqual([{ ref: '1.3.1.1', type: 'SS', lag: 2 }]);
      expect(r.warnings).toEqual([]);
    }
  });
  it('la ruta la entrega como descarga CSV con BOM', async () => {
    const res = GET_OUTLINE();
    expect(res.headers.get('content-type')).toContain('text/csv');
    expect(res.headers.get('content-disposition')).toContain(OUTLINE_TEMPLATE_NAME);
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes)).toBe(OUTLINE_TEMPLATE);
  });
});
