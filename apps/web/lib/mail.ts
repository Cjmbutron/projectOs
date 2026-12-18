import nodemailer from 'nodemailer';

/**
 * Correo saliente por SMTP propio (ADR-005: la cuenta de correo del hosting cPanel).
 * Sin SMTP_HOST y SMTP_FROM el correo está «sin configurar»: las pantallas lo dicen y no invitan,
 * en lugar de crear invitaciones que nadie recibiría.
 *
 * Variables: SMTP_HOST, SMTP_PORT (587 por defecto; 465 usa TLS directo), SMTP_USER, SMTP_PASS,
 * SMTP_FROM («Project OS <proyectos@tudominio.com>»). SMTP_SECURE=true fuerza TLS directo.
 */
export interface MailConfig { host: string; port: number; secure: boolean; user: string | null; pass: string | null; from: string }
export interface Mail { to: string; subject: string; text: string; html: string }
export interface Transport { sendMail(mail: { from: string; to: string; subject: string; text: string; html: string }): Promise<unknown> }

type Env = Record<string, string | undefined>;

export function readMailConfig(env: Env = process.env): MailConfig | null {
  const host = env.SMTP_HOST?.trim();
  const from = env.SMTP_FROM?.trim();
  if (!host || !from) return null;
  const rawPort = env.SMTP_PORT?.trim();
  const port = rawPort ? Number(rawPort) : 587;
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  const secure = env.SMTP_SECURE ? env.SMTP_SECURE.trim().toLowerCase() === 'true' : port === 465;
  const user = env.SMTP_USER?.trim() || null;
  const pass = env.SMTP_PASS ?? null;
  if ((user && !pass) || (!user && pass)) return null; // credenciales a medias: mejor «sin configurar» que fallar al enviar
  return { host, port, secure, user, pass, from };
}

export const isMailConfigured = (env: Env = process.env) => readMailConfig(env) !== null;

export function createTransport(cfg: MailConfig): Transport {
  return nodemailer.createTransport({
    host: cfg.host, port: cfg.port, secure: cfg.secure,
    auth: cfg.user ? { user: cfg.user, pass: cfg.pass ?? '' } : undefined,
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000,
  });
}

/** Envía un correo. Devuelve false (sin lanzar) si no hay configuración o el servidor lo rechaza. */
export async function sendMail(mail: Mail, opts: { env?: Env; transport?: Transport } = {}): Promise<boolean> {
  const cfg = readMailConfig(opts.env ?? process.env);
  if (!cfg) return false;
  try {
    await (opts.transport ?? createTransport(cfg)).sendMail({ from: cfg.from, to: mail.to, subject: mail.subject, text: mail.text, html: mail.html });
    return true;
  } catch (e) {
    // Solo el motivo técnico (código y respuesta del servidor): nunca la contraseña ni el contenido del correo
    const err = e as { code?: string; responseCode?: number; response?: string; message?: string };
    console.error('[mail] envío fallido:', err.code ?? '', err.responseCode ?? '', (err.response ?? err.message ?? '').toString().slice(0, 300));
    return false;
  }
}
