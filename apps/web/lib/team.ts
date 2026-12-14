/** Equipo: roles de la organización, invitaciones y su correo. Todo puro (la base decide los permisos de verdad). */

export interface OrgRole { id: string; key: string | null; name: string; is_system: boolean }
export interface OrgMember { user_id: string; display_name: string | null; email: string | null; membership_type: string; role_id: string; status: string; joined_at: string; suspended_at: string | null }
export interface InvitationRow { id: string; email: string; role_id: string; membership_type: string; expires_at: string; accepted_at: string | null; revoked_at: string | null; created_at: string }

export const MEMBERSHIP_LABEL: Record<string, string> = { internal: 'Interno', external: 'Externo' };
export const MEMBER_STATUS_LABEL: Record<string, string> = { active: 'Activo', suspended: 'Suspendido' };
export const INVITATION_STATUS_LABEL = { pending: 'Pendiente', accepted: 'Aceptada', revoked: 'Revocada', expired: 'Vencida' } as const;
export type InvitationStatus = keyof typeof INVITATION_STATUS_LABEL;

export const invitationStatus = (i: Pick<InvitationRow, 'accepted_at' | 'revoked_at' | 'expires_at'>, nowIso: string): InvitationStatus =>
  i.accepted_at ? 'accepted' : i.revoked_at ? 'revoked' : Date.parse(i.expires_at) <= Date.parse(nowIso) ? 'expired' : 'pending';

/** El tipo de membresía sale del rol: «Invitado externo» es externo y todos los demás son internos. */
export const membershipTypeFor = (role: Pick<OrgRole, 'key' | 'is_system'>) => (role.is_system && role.key === 'guest' ? 'external' : 'internal');

/** Roles que una persona puede recibir: solo un owner entrega el rol de owner; los externos solo pueden ser invitados externos. */
export function assignableRoles(roles: OrgRole[], membershipType: 'internal' | 'external' | 'any', iAmOwner: boolean): OrgRole[] {
  return roles.filter((r) => {
    const guest = r.is_system && r.key === 'guest';
    if (membershipType === 'external' && !guest) return false;
    if (membershipType === 'internal' && guest) return false;
    if (r.is_system && r.key === 'owner' && !iAmOwner) return false;
    return true;
  });
}

const EMAIL_RE = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseInviteForm(fd: FormData): { ok: true; email: string; roleId: string } | { ok: false; error: 'invalid_invite' } {
  const email = String(fd.get('email') ?? '').trim().toLowerCase();
  const roleId = String(fd.get('role') ?? '');
  if (email.length > 254 || !EMAIL_RE.test(email) || !UUID_RE.test(roleId)) return { ok: false, error: 'invalid_invite' };
  return { ok: true, email, roleId };
}

/** Código estable a partir del error de la base (primera línea del mensaje). */
export function teamErrorCode(message: string | undefined | null, code?: string | null): string {
  const first = (message ?? '').split('\n')[0].trim();
  const known = ['already_member', 'invalid_role', 'invalid_membership_type', 'external_requires_guest_role', 'internal_cannot_be_guest',
    'only_owner_can_change_owner', 'member_not_found', 'invalid_status', 'invitation_not_pending', 'invalid_or_expired_invitation', 'email_not_verified'];
  if (known.includes(first)) return first;
  return code === '42501' ? 'forbidden' : 'other';
}

export const invitationLink = (origin: string, token: string) => `${origin.replace(/\/+$/, '')}/invitaciones/aceptar?token=${encodeURIComponent(token)}`;
export const TOKEN_RE = /^[0-9a-f]{64}$/;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Correo de invitación. El enlace es lo único sensible: va una sola vez, en el texto y en el botón. */
export function buildInvitationMail(a: { to: string; orgName: string; inviterName: string | null; roleName: string; link: string; expiresAt: string; timeZone: string }) {
  const until = new Intl.DateTimeFormat('es-BO', { dateStyle: 'long', timeZone: a.timeZone }).format(new Date(a.expiresAt));
  const who = a.inviterName?.trim() || 'Un administrador';
  const subject = `Te invitaron a ${a.orgName} en Project OS`;
  const text = [
    `${who} te invitó a unirte a «${a.orgName}» en Project OS con el rol «${a.roleName}».`,
    '',
    'Para aceptar, abre este enlace con la cuenta que usa este mismo correo:',
    a.link,
    '',
    `El enlace vence el ${until}. Si aún no tienes cuenta, regístrate primero con este correo, confírmalo y luego vuelve a abrir el enlace.`,
    'Si no esperabas esta invitación, ignora este mensaje.',
  ].join('\n');
  const html = `<p>${esc(who)} te invitó a unirte a <strong>${esc(a.orgName)}</strong> en Project OS con el rol <strong>${esc(a.roleName)}</strong>.</p>`
    + `<p><a href="${esc(a.link)}">Aceptar la invitación</a></p>`
    + `<p>Ábrela con la cuenta que usa este mismo correo. El enlace vence el ${esc(until)}. Si aún no tienes cuenta, regístrate primero con este correo, confírmalo y luego vuelve a abrir el enlace.</p>`
    + '<p>Si no esperabas esta invitación, ignora este mensaje.</p>';
  return { to: a.to, subject, text, html };
}
