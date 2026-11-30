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
