import { describe, expect, it } from 'vitest';
import { heatMatrix, isActive, parseRiskForm, riskCode, riskErrorCode, riskLevel, riskSummary, sortRisks, type RiskLike } from '../lib/risks';

const risk = (o: Partial<RiskLike> & { number: number }): RiskLike => ({ id: `r${o.number}`, title: `R${o.number}`, probability: 3, impact: 3, score: 9, status: 'open', due_date: null, ...o });
const form = (o: Record<string, string>) => { const fd = new FormData(); for (const [k, v] of Object.entries(o)) fd.set(k, v); return fd; };
const valid = { title: ' Retraso del proveedor ', probability: '4', impact: '5' };

describe('niveles', () => {
  it('7 es bajo, 8 medio, 14 medio, 15 alto', () => {
    expect([1, 7, 8, 14, 15, 25].map(riskLevel)).toEqual(['low', 'low', 'medium', 'medium', 'high', 'high']);
  });
  it('código con dos cifras', () => { expect(riskCode(3)).toBe('R-03'); expect(riskCode(12)).toBe('R-12'); expect(riskCode(120)).toBe('R-120'); });
  it('activo = abierto o en mitigación', () => {
    expect(['open', 'mitigating', 'closed', 'materialized'].map(isActive)).toEqual([true, true, false, false]);
  });
});

describe('orden y resumen', () => {
  const rs = [risk({ number: 1, score: 4, probability: 2, impact: 2 }), risk({ number: 2, score: 20, probability: 4, impact: 5 }),
    risk({ number: 3, score: 25, probability: 5, impact: 5, status: 'closed' }), risk({ number: 4, score: 20, probability: 5, impact: 4 }), risk({ number: 5, score: 12, status: 'materialized' })];
  it('activos primero, luego puntaje, luego impacto, luego número', () => {
    expect(sortRisks(rs).map((r) => r.number)).toEqual([2, 4, 1, 3, 5]);
  });
  it('no modifica la lista original', () => { const copy = rs.map((r) => r.number); sortRisks(rs); expect(rs.map((r) => r.number)).toEqual(copy); });
  it('resumen: activos, altos, vencidos y ocurridos', () => {
    const s = riskSummary([...rs, risk({ number: 6, score: 9, due_date: '2026-12-01' }), risk({ number: 7, score: 9, status: 'closed', due_date: '2026-12-01' })], '2026-12-10');
    expect(s).toEqual({ active: 4, high: 2, overdue: 1, materialized: 1 });
  });
  it('una fecha de hoy no está vencida', () => {
    expect(riskSummary([risk({ number: 1, due_date: '2026-12-10' })], '2026-12-10').overdue).toBe(0);
  });
});

describe('matriz de calor', () => {
  it('es de 5 por 5, con impacto 5 arriba y probabilidad 1 a la izquierda', () => {
    const m = heatMatrix([]);
    expect(m).toHaveLength(5);
    expect(m.every((row) => row.length === 5)).toBe(true);
    expect(m[0][0]).toMatchObject({ impact: 5, probability: 1 });
    expect(m[4][4]).toMatchObject({ impact: 1, probability: 5 });
  });
  it('cuenta solo riesgos activos en su celda y colorea por nivel', () => {
    const m = heatMatrix([risk({ number: 1, probability: 4, impact: 5 }), risk({ number: 2, probability: 4, impact: 5, status: 'mitigating' }),
      risk({ number: 3, probability: 4, impact: 5, status: 'closed' }), risk({ number: 4, probability: 1, impact: 1 })]);
    const cell = m[0][3];
    expect(cell).toMatchObject({ impact: 5, probability: 4, count: 2, level: 'high' });
    expect(m[4][0]).toMatchObject({ count: 1, level: 'low' });
    expect(m.flat().reduce((a, c) => a + c.count, 0)).toBe(3);
  });
});

describe('formulario', () => {
  it('lo mínimo: título, probabilidad e impacto', () => {
    const r = parseRiskForm(form(valid));
    expect(r).toEqual({ ok: true, value: { title: 'Retraso del proveedor', description: null, probability: 4, impact: 5, status: 'open', response: null, mitigation: null, owner_id: null, due_date: null } });
  });
  it('lee todos los campos', () => {
    const r = parseRiskForm(form({ ...valid, description: ' d ', status: 'mitigating', response: 'transfer', mitigation: ' m ', owner: '123e4567-e89b-12d3-a456-426614174000', due_date: '2026-12-31' }));
    expect(r).toMatchObject({ ok: true, value: { description: 'd', status: 'mitigating', response: 'transfer', mitigation: 'm', owner_id: '123e4567-e89b-12d3-a456-426614174000', due_date: '2026-12-31' } });
  });
  it.each([
    ['sin título', { ...valid, title: '  ' }], ['título de 201', { ...valid, title: 'x'.repeat(201) }],
    ['probabilidad 0', { ...valid, probability: '0' }], ['probabilidad 6', { ...valid, probability: '6' }], ['probabilidad decimal', { ...valid, probability: '2.5' }],
    ['probabilidad vacía', { ...valid, probability: '' }], ['impacto 0', { ...valid, impact: '0' }], ['impacto texto', { ...valid, impact: 'alto' }],
    ['estado inventado', { ...valid, status: 'raro' }], ['respuesta inventada', { ...valid, response: 'raro' }],
    ['responsable no válido', { ...valid, owner: 'juan' }], ['fecha mal escrita', { ...valid, due_date: '31/12/2026' }], ['fecha imposible', { ...valid, due_date: '2026-02-30' }],
    ['descripción de 2001', { ...valid, description: 'x'.repeat(2001) }], ['mitigación de 2001', { ...valid, mitigation: 'x'.repeat(2001) }],
  ])('rechaza: %s', (_n, f) => { expect(parseRiskForm(form(f as Record<string, string>))).toEqual({ ok: false, error: 'invalid_risk' }); });
  it('acepta 200 caracteres de título y 2000 de descripción', () => {
    expect(parseRiskForm(form({ ...valid, title: 'x'.repeat(200), description: 'y'.repeat(2000) })).ok).toBe(true);
  });
});

describe('errores de la base', () => {
  it('traduce a códigos estables', () => {
    expect(riskErrorCode(null)).toBe('');
    expect(riskErrorCode({ message: 'risk_owner_not_member', code: 'P0001' })).toBe('risk_owner_not_member');
    expect(riskErrorCode({ message: 'project_read_only' })).toBe('project_read_only');
    expect(riskErrorCode({ code: '42501', message: 'x' })).toBe('forbidden');
    expect(riskErrorCode({ code: '23514', message: 'x' })).toBe('invalid_risk');
    expect(riskErrorCode({ code: '99999', message: 'x' })).toBe('unknown');
  });
});
