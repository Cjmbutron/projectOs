import { describe, expect, it } from 'vitest';
import { decodeUpload } from '../lib/import/decode';
import { parseOutlineCsv } from '../lib/import/outline';

describe('decodeUpload', () => {
  it('UTF-8 (con o sin BOM) se lee tal cual', () => {
    expect(decodeUpload(new TextEncoder().encode('Preparación'))).toBe('Preparación');
    expect(decodeUpload(new Uint8Array([0xef, 0xbb, 0xbf, 0x41])).replace('﻿', '')).toBe('A');
  });
  it('Windows-1252 (CSV de Excel en español) conserva acentos y eñes', () => {
    // «Preparación para sesión, año» en Windows-1252: ó = 0xF3, ñ = 0xF1
    const bytes = Uint8Array.from([...'Preparaci'].map((c) => c.charCodeAt(0)).concat([0xf3], [...'n a'].map((c) => c.charCodeAt(0)), [0xf1], [...'o'].map((c) => c.charCodeAt(0))));
    expect(decodeUpload(bytes)).toBe('Preparación año');
  });
  it('un esquema en Windows-1252 se importa con los nombres correctos', () => {
    const latin1 = (s: string) => Uint8Array.from([...s].map((c) => c.charCodeAt(0)));
    const r = parseOutlineCsv(decodeUpload(latin1('edt;nombre;duracion\n1;Planificación;\n1.1;Sesión;2')));
    expect(r && r.ok && r.groups[0].name).toBe('Planificación');
    expect(r && r.ok && r.rows[0].name).toBe('Sesión');
  });
});
