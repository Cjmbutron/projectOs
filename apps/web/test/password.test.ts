import { describe, expect, it } from 'vitest';
import { resetRedirect, validateNewPassword } from '../lib/auth/password';
import { FINISHED_STATUSES, isFinished } from '../lib/project-status';
import { activeHref, NAV_ITEMS } from '../lib/nav';
import { loginPathFor } from '../lib/auth/redirect';

describe('validateNewPassword', () => {
  const ok = 'una-clave-larga-1';
  it('acepta una contraseña válida', () => expect(validateNewPassword({ current: 'vieja', next: ok, confirm: ok })).toEqual({ ok: true, next: ok }));
  it('rechaza corta, distinta de la confirmación, igual a la actual y vacía', () => {
    expect(validateNewPassword({ next: 'corta', confirm: 'corta' })).toEqual({ ok: false, error: 'weak_password' });
    expect(validateNewPassword({ next: ok, confirm: ok + 'x' })).toEqual({ ok: false, error: 'password_mismatch' });
    expect(validateNewPassword({ current: ok, next: ok, confirm: ok })).toEqual({ ok: false, error: 'same_password' });
    expect(validateNewPassword({ next: '', confirm: '' })).toEqual({ ok: false, error: 'invalid_request' });
    expect(validateNewPassword({ next: 5, confirm: 5 })).toEqual({ ok: false, error: 'invalid_request' });
    expect(validateNewPassword({ next: 'a'.repeat(257), confirm: 'a'.repeat(257) })).toEqual({ ok: false, error: 'invalid_request' });
  });
  it('sin contraseña actual (restablecer) no compara con ella', () => expect(validateNewPassword({ current: null, next: ok, confirm: ok }).ok).toBe(true));
  it('exactamente 12 caracteres vale', () => expect(validateNewPassword({ next: 'a'.repeat(12), confirm: 'a'.repeat(12) }).ok).toBe(true));
});
describe('resetRedirect', () => {
  it('vuelve al sitio y pasa por /auth/confirm hacia /restablecer', () => {
    expect(resetRedirect('https://app.test/')).toBe('https://app.test/auth/confirm?next=%2Frestablecer');
  });
});
describe('finalizados', () => {
  it('cerrado y cancelado son finalizados; el resto, no', () => {
    expect(FINISHED_STATUSES).toEqual(['closed', 'cancelled']);
    expect(isFinished('closed')).toBe(true);
    expect(isFinished('cancelled')).toBe(true);
    for (const s of ['draft', 'proposed', 'approved', 'planning', 'executing', 'on_hold', 'closing']) expect(isFinished(s)).toBe(false);
  });
  it('la barra lateral tiene Finalizados y Mi cuenta', () => {
    expect(activeHref('/finalizados')).toBe('/finalizados');
    expect(activeHref('/cuenta')).toBe('/cuenta');
    expect(NAV_ITEMS.map((i) => i.label)).toEqual(expect.arrayContaining(['Finalizados', 'Mi cuenta', 'Equipo']));
  });
  it('la pantalla pública de recuperación no pierde el destino', () => expect(loginPathFor('/restablecer', '')).toBe('/login?next=%2Frestablecer'));
});
