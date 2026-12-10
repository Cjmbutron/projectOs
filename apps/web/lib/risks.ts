/** Registro de riesgos: escalas, niveles, matriz de calor y lectura del formulario. */

export const RISK_STATUSES = ['open', 'mitigating', 'closed', 'materialized'] as const;
export const RISK_RESPONSES = ['mitigate', 'avoid', 'transfer', 'accept'] as const;
export type RiskStatus = (typeof RISK_STATUSES)[number];
export type RiskResponse = (typeof RISK_RESPONSES)[number];
export type RiskLevel = 'high' | 'medium' | 'low';

export const STATUS_LABEL: Record<RiskStatus, string> = { open: 'Abierto', mitigating: 'En mitigación', closed: 'Cerrado', materialized: 'Ocurrió' };
export const RESPONSE_LABEL: Record<RiskResponse, string> = { mitigate: 'Mitigar', avoid: 'Evitar', transfer: 'Transferir', accept: 'Aceptar' };
export const LEVEL_LABEL: Record<RiskLevel, string> = { high: 'Alto', medium: 'Medio', low: 'Bajo' };
export const LEVEL_BADGE: Record<RiskLevel, string> = { high: 'badge-danger', medium: 'badge-warn', low: 'badge-ok' };
export const PROBABILITY_LABEL = ['', 'Muy baja', 'Baja', 'Media', 'Alta', 'Muy alta'];
export const IMPACT_LABEL = ['', 'Muy bajo', 'Bajo', 'Medio', 'Alto', 'Muy alto'];

/** Escala usual 5×5: 15 a 25 alto, 8 a 14 medio, 1 a 7 bajo. */
export function riskLevel(score: number): RiskLevel {
  return score >= 15 ? 'high' : score >= 8 ? 'medium' : 'low';
}

/** Un riesgo está «activo» mientras no se cierre ni haya ocurrido: es el que cuenta en la matriz. */
export const isActive = (status: string) => status === 'open' || status === 'mitigating';

export interface RiskLike { id: string; number: number; title: string; probability: number; impact: number; score: number; status: string; due_date: string | null }

/** Más grave primero; a igual puntaje, el de número menor. Los activos van antes que los cerrados. */
export function sortRisks<T extends RiskLike>(risks: T[]): T[] {
  return [...risks].sort((a, b) =>
    Number(isActive(b.status)) - Number(isActive(a.status)) || b.score - a.score || b.impact - a.impact || a.number - b.number);
}

/** Matriz de calor: celdas por impacto (fila, 5 arriba) y probabilidad (columna), con el conteo de riesgos activos. */
export function heatMatrix(risks: RiskLike[]): { impact: number; probability: number; count: number; level: RiskLevel }[][] {
  const rows: { impact: number; probability: number; count: number; level: RiskLevel }[][] = [];
  for (let impact = 5; impact >= 1; impact--) {
    const row = [];
    for (let probability = 1; probability <= 5; probability++) {
      const count = risks.filter((r) => isActive(r.status) && r.impact === impact && r.probability === probability).length;
      row.push({ impact, probability, count, level: riskLevel(impact * probability) });
    }
    rows.push(row);
  }
  return rows;
}

export function riskSummary(risks: RiskLike[], today: string) {
  const active = risks.filter((r) => isActive(r.status));
  return {
    active: active.length,
    high: active.filter((r) => riskLevel(r.score) === 'high').length,
    overdue: active.filter((r) => r.due_date !== null && r.due_date.slice(0, 10) < today).length,
    materialized: risks.filter((r) => r.status === 'materialized').length,
  };
}

export const riskCode = (n: number) => `R-${String(n).padStart(2, '0')}`;

export interface RiskInput {
  title: string; description: string | null; probability: number; impact: number; status: RiskStatus;
  response: RiskResponse | null; mitigation: string | null; owner_id: string | null; due_date: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isRealDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

/** Lee el formulario de alta o edición. Los textos vacíos pasan a null; todo lo demás se valida antes de ir a la base. */
export function parseRiskForm(fd: FormData): { ok: true; value: RiskInput } | { ok: false; error: 'invalid_risk' } {
  const bad = { ok: false, error: 'invalid_risk' } as const;
  const text = (k: string) => String(fd.get(k) ?? '').trim();
  const title = text('title');
  if (!title || title.length > 200) return bad;
  const description = text('description') || null;
  const mitigation = text('mitigation') || null;
  if ((description?.length ?? 0) > 2000 || (mitigation?.length ?? 0) > 2000) return bad;
  const int = (k: string) => { const v = text(k); return /^[1-5]$/.test(v) ? Number(v) : NaN; };
  const probability = int('probability'); const impact = int('impact');
  if (Number.isNaN(probability) || Number.isNaN(impact)) return bad;
  const status = text('status') || 'open';
  if (!(RISK_STATUSES as readonly string[]).includes(status)) return bad;
  const response = text('response');
  if (response && !(RISK_RESPONSES as readonly string[]).includes(response)) return bad;
  const owner = text('owner');
  if (owner && !UUID.test(owner)) return bad;
  const due = text('due_date');
  if (due && !isRealDate(due)) return bad;
  return { ok: true, value: { title, description, probability, impact, status: status as RiskStatus,
    response: (response || null) as RiskResponse | null, mitigation, owner_id: owner || null, due_date: due || null } };
}

/** Código estable a partir del error de PostgREST. */
export function riskErrorCode(error: { message?: string; code?: string } | null | undefined): string {
  if (!error) return '';
  const first = (error.message ?? '').split('\n')[0].trim();
  if (first === 'risk_owner_not_member' || first === 'project_read_only' || first === 'forbidden') return first;
  if (error.code === '42501') return 'forbidden';
  if (error.code === '23514') return 'invalid_risk';
  return 'unknown';
}
