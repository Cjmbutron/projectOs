import { describe, expect, it } from 'vitest';
import { parseActivitiesCsv } from '../lib/import/csv';
import { ACTIVITIES_TEMPLATE } from '../lib/import/template';
import { GET } from '../app/api/plantillas/actividades/route';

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
