import { describe, expect, it } from 'vitest';
import { formatShift, milestoneState, workingDaysBetween } from '@/lib/milestones';
import { makeCalendar } from '@/lib/planned';

const cal = makeCalendar([1, 2, 3, 4, 5], []);
describe('milestoneState', () => {
  it('cumplido gana aunque la fecha haya pasado', () => expect(milestoneState('2026-11-01', 100, '2026-11-30')).toBe('done'));
  it('atrasado solo si la fecha es anterior a hoy', () => {
    expect(milestoneState('2026-11-29', 0, '2026-11-30')).toBe('late');
    expect(milestoneState('2026-11-30', 0, '2026-11-30')).toBe('pending');
    expect(milestoneState('2026-12-01', 0, '2026-11-30')).toBe('pending');
  });
  it('sin fecha', () => expect(milestoneState(null, 0, '2026-11-30')).toBe('unscheduled'));
});
describe('workingDaysBetween', () => {
  it('misma fecha: 0', () => expect(workingDaysBetween('2026-11-25', '2026-11-25', cal)).toBe(0));
  it('cuenta días hábiles, positivo si es posterior', () => {
    expect(workingDaysBetween('2026-11-25', '2026-11-26', cal)).toBe(1);
    expect(workingDaysBetween('2026-11-27', '2026-11-30', cal)).toBe(1); // vie → lun
    expect(workingDaysBetween('2026-11-23', '2026-11-30', cal)).toBe(5);
  });
  it('negativo si es anterior', () => {
    expect(workingDaysBetween('2026-11-30', '2026-11-27', cal)).toBe(-1);
    expect(workingDaysBetween('2026-11-30', '2026-11-23', cal)).toBe(-5);
  });
  it('un feriado no cuenta', () => expect(workingDaysBetween('2026-11-23', '2026-11-25', makeCalendar([1, 2, 3, 4, 5], [{ day: '2026-11-24', kind: 'holiday' }]))).toBe(1));
});
describe('formatShift', () => {
  it('formatos', () => {
    expect(formatShift(0)).toBe('Sin cambio'); expect(formatShift(2)).toBe('+2 d'); expect(formatShift(-3)).toBe('−3 d'); expect(formatShift(null)).toBe('—');
  });
});

import { deadlineMargin, deadlineState, formatMargin, needsAttention } from '@/lib/milestones';
describe('deadlineState', () => {
  const T = '2026-12-03';
  it('sin límite', () => expect(deadlineState('2026-12-10', null, 0, T)).toBe('none'));
  it('pendiente dentro del plazo / calculado fuera de plazo / vencido', () => {
    expect(deadlineState('2026-12-10', '2026-12-15', 0, T)).toBe('ok');
    expect(deadlineState('2026-12-15', '2026-12-15', 0, T)).toBe('ok');
    expect(deadlineState('2026-12-16', '2026-12-15', 0, T)).toBe('at_risk');
    expect(deadlineState('2026-12-01', '2026-12-02', 0, T)).toBe('overdue');
    expect(deadlineState('2026-12-01', '2026-12-03', 0, T)).toBe('ok'); // el día del límite aún no está vencido
  });
  it('sin fecha calculada y pendiente: dentro del plazo hasta que venza', () => {
    expect(deadlineState(null, '2026-12-15', 0, T)).toBe('ok');
    expect(deadlineState(null, '2026-12-01', 0, T)).toBe('overdue');
  });
  it('cumplido', () => {
    expect(deadlineState('2026-12-02', '2026-12-15', 100, T)).toBe('met');
    expect(deadlineState('2026-12-20', '2026-12-15', 100, T)).toBe('missed');
    expect(deadlineState('2026-12-01', '2026-12-02', 100, '2027-01-01')).toBe('met');
  });
});
describe('deadlineMargin y formatMargin', () => {
  it('días hábiles entre fecha calculada y límite', () => {
    expect(deadlineMargin('2026-12-03', '2026-12-08', cal)).toBe(3); // jue → mar: vie, lun, mar
    expect(deadlineMargin('2026-12-08', '2026-12-03', cal)).toBe(-3);
    expect(deadlineMargin('2026-12-03', '2026-12-03', cal)).toBe(0);
    expect(deadlineMargin(null, '2026-12-03', cal)).toBeNull();
  });
  it('formatos', () => {
    expect(formatMargin(3)).toBe('3 d de margen'); expect(formatMargin(0)).toBe('Sin margen');
    expect(formatMargin(-2)).toBe('2 d fuera de plazo'); expect(formatMargin(null)).toBe('—');
  });
  it('atención', () => {
    expect(needsAttention('overdue')).toBe(true); expect(needsAttention('at_risk')).toBe(true);
    for (const s of ['none', 'met', 'ok', 'missed'] as const) expect(needsAttention(s)).toBe(false);
  });
});
