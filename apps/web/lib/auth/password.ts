/** Reglas de contraseña nueva (las mismas del registro: mínimo 12 caracteres). Puro. */
export const MIN_PASSWORD = 12;
export const MAX_PASSWORD = 256;

export type PasswordError = 'weak_password' | 'password_mismatch' | 'same_password' | 'invalid_request';

export function validateNewPassword(input: { current?: string | null; next: unknown; confirm: unknown }): { ok: true; next: string } | { ok: false; error: PasswordError } {
  const next = typeof input.next === 'string' ? input.next : '';
  const confirm = typeof input.confirm === 'string' ? input.confirm : '';
  if (!next || next.length > MAX_PASSWORD) return { ok: false, error: 'invalid_request' };
  if (next.length < MIN_PASSWORD) return { ok: false, error: 'weak_password' };
  if (next !== confirm) return { ok: false, error: 'password_mismatch' };
  if (input.current != null && input.current === next) return { ok: false, error: 'same_password' };
  return { ok: true, next };
}

/** Dirección de regreso del correo de restablecimiento: siempre del propio sitio. */
export function resetRedirect(origin: string): string {
  return `${origin.replace(/\/+$/, '')}/auth/confirm?next=${encodeURIComponent('/restablecer')}`;
}
