import { describe, expect, it } from 'vitest';
import { assignableRoles, buildInvitationMail, invitationLink, invitationStatus, membershipTypeFor, parseInviteForm, teamErrorCode, TOKEN_RE, type OrgRole } from '@/lib/team';
import { loginPathFor } from '@/lib/auth/redirect';
import { NAV_ITEMS } from '@/lib/nav';
import { messageFor } from '@/lib/errors';

const role = (key: string | null, is_system = true): OrgRole => ({ id: `id-${key}`, key, name: key ?? 'Personalizado', is_system });
const ROLES = [role('owner'), role('admin'), role('member'), role('guest'), role(null, false)];
const fd = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
const UUID = '11111111-1111-4111-8111-111111111111';

describe('roles asignables', () => {
  it('internos: sin invitado externo; externos: solo invitado externo', () => {
    expect(assignableRoles(ROLES, 'internal', true).map((r) => r.key)).toEqual(['owner', 'admin', 'member', null]);
    expect(assignableRoles(ROLES, 'external', true).map((r) => r.key)).toEqual(['guest']);
  });
  it('solo un owner puede dar el rol de owner', () => {
    expect(assignableRoles(ROLES, 'internal', false).map((r) => r.key)).not.toContain('owner');
    expect(assignableRoles(ROLES, 'any', true)).toHaveLength(5);
    expect(assignableRoles(ROLES, 'any', false)).toHaveLength(4);
  });
  it('un rol personalizado con clave «guest» o «owner» no se confunde con el del sistema', () => {
    const fake = [{ id: 'x', key: 'owner', name: 'Dueño', is_system: false }, { id: 'y', key: 'guest', name: 'Visita', is_system: false }];
    expect(assignableRoles(fake, 'internal', false).map((r) => r.id)).toEqual(['x', 'y']);
    expect(membershipTypeFor(fake[1])).toBe('internal');
  });
  it('el tipo de membresía sale del rol', () => {
    expect(membershipTypeFor(role('guest'))).toBe('external');
    expect(membershipTypeFor(role('member'))).toBe('internal');
  });
});

describe('formulario de invitación', () => {
  it('correo en minúsculas y sin espacios, rol uuid', () => {
    expect(parseInviteForm(fd({ email: '  Ana@Empresa.COM ', role: UUID }))).toEqual({ ok: true, email: 'ana@empresa.com', roleId: UUID });
  });
  it('rechaza correos y roles inválidos', () => {
    for (const email of ['', 'sin-arroba', 'a@b', 'a b@c.com', 'a@b.c', 'x@y.com, z@w.com', 'a@b.com>', `${'a'.repeat(250)}@b.com`]) {
      expect(parseInviteForm(fd({ email, role: UUID })).ok).toBe(false);
    }
    expect(parseInviteForm(fd({ email: 'a@b.com', role: 'admin' })).ok).toBe(false);
    expect(parseInviteForm(fd({ email: 'a@b.com' })).ok).toBe(false);
  });
});

describe('estado de una invitación', () => {
  const base = { accepted_at: null, revoked_at: null, expires_at: '2026-12-20T00:00:00Z' };
  it('pendiente, vencida, aceptada y revocada (la aceptada gana a la vencida)', () => {
    expect(invitationStatus(base, '2026-12-12T00:00:00Z')).toBe('pending');
    expect(invitationStatus(base, '2026-12-20T00:00:00Z')).toBe('expired');
    expect(invitationStatus({ ...base, accepted_at: '2026-12-13T00:00:00Z' }, '2027-01-01T00:00:00Z')).toBe('accepted');
    expect(invitationStatus({ ...base, revoked_at: '2026-12-13T00:00:00Z' }, '2026-12-14T00:00:00Z')).toBe('revoked');
  });
});

describe('errores de la base', () => {
  it('reconoce los códigos conocidos por la primera línea', () => {
    expect(teamErrorCode('already_member\nDETAIL: x')).toBe('already_member');
    expect(teamErrorCode('only_owner_can_change_owner')).toBe('only_owner_can_change_owner');
  });
  it('permiso → forbidden; lo demás → other (sin filtrar mensajes internos)', () => {
    expect(teamErrorCode('permission denied for table x', '42501')).toBe('forbidden');
    expect(teamErrorCode('relation "x" does not exist', '42P01')).toBe('other');
    expect(teamErrorCode(null)).toBe('other');
  });
  it('todos los códigos del equipo tienen mensaje en español', () => {
    for (const c of ['invalid_invite', 'mail_not_configured', 'mail_failed', 'already_member', 'invalid_role', 'external_requires_guest_role', 'internal_cannot_be_guest',
      'only_owner_can_change_owner', 'member_not_found', 'invitation_not_pending', 'invalid_or_expired_invitation', 'cannot_change_self']) {
      expect(messageFor(c)).not.toBe(messageFor('codigo_inexistente_xyz'));
    }
  });
});

describe('enlace y correo de invitación', () => {
  const token = 'a'.repeat(64);
  it('el enlace codifica el token y no duplica la barra final', () => {
    expect(invitationLink('https://app.test/', token)).toBe(`https://app.test/invitaciones/aceptar?token=${token}`);
    expect(TOKEN_RE.test(token)).toBe(true);
    expect(TOKEN_RE.test('abc')).toBe(false);
    expect(TOKEN_RE.test('A'.repeat(64))).toBe(false);
  });
  const mail = buildInvitationMail({ to: 'ana@x.com', orgName: 'Acme <SRL>', inviterName: 'Cristhian "PM"', roleName: 'Miembro', link: invitationLink('https://app.test', token), expiresAt: '2026-12-19T12:00:00Z', timeZone: 'America/La_Paz' });
  it('asunto, destinatario y enlace una sola vez en el texto', () => {
    expect(mail.to).toBe('ana@x.com');
    expect(mail.subject).toBe('Te invitaron a Acme <SRL> en Project OS');
    expect(mail.text.split(token).length - 1).toBe(1);
    expect(mail.text).toMatch(/Cristhian "PM" te invitó/);
    expect(mail.text).toMatch(/19 de diciembre de 2026/);
  });
  it('el HTML escapa nombres con caracteres especiales', () => {
    expect(mail.html).toContain('Acme &lt;SRL&gt;');
    expect(mail.html).toContain('Cristhian &quot;PM&quot;');
    expect(mail.html).not.toContain('<SRL>');
  });
  it('sin nombre de quien invita usa «Un administrador»', () => {
    expect(buildInvitationMail({ to: 'a@b.com', orgName: 'X', inviterName: '  ', roleName: 'R', link: 'https://l', expiresAt: '2026-12-19T12:00:00Z', timeZone: 'UTC' }).text).toMatch(/^Un administrador te invitó/);
  });
});

describe('volver tras iniciar sesión', () => {
  it('conserva la ruta y su consulta (p. ej. la invitación)', () => {
    expect(loginPathFor('/invitaciones/aceptar', '?token=abc')).toBe('/login?next=%2Finvitaciones%2Faceptar%3Ftoken%3Dabc');
    expect(loginPathFor('/team', '')).toBe('/login?next=%2Fteam');
  });
  it('la raíz y rutas raras van a /login a secas', () => {
    expect(loginPathFor('/', '')).toBe('/login');
    expect(loginPathFor('//evil.com', '')).toBe('/login');
    expect(loginPathFor('', '')).toBe('/login');
  });
});

describe('barra lateral', () => {
  it('incluye «Equipo»', () => { expect(NAV_ITEMS.map((n) => n.href)).toContain('/team'); });
});
