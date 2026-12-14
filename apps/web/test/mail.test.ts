import { describe, expect, it } from 'vitest';
import { isMailConfigured, readMailConfig, sendMail, type Transport } from '@/lib/mail';

const MAIL = { to: 'ana@x.com', subject: 'Hola', text: 't', html: '<p>t</p>' };
const base = { SMTP_HOST: 'mail.example.com', SMTP_FROM: 'Project OS <proyectos@example.com>' };

describe('configuración SMTP', () => {
  it('sin servidor o sin remitente está sin configurar', () => {
    expect(readMailConfig({})).toBeNull();
    expect(readMailConfig({ SMTP_HOST: 'x' })).toBeNull();
    expect(readMailConfig({ SMTP_FROM: 'a@b.com' })).toBeNull();
    expect(isMailConfigured({})).toBe(false);
  });
  it('valores por defecto: puerto 587, STARTTLS y sin credenciales', () => {
    expect(readMailConfig(base)).toEqual({ host: 'mail.example.com', port: 587, secure: false, user: null, pass: null, from: base.SMTP_FROM });
  });
  it('el puerto 465 usa TLS directo; SMTP_SECURE lo fuerza o lo quita', () => {
    expect(readMailConfig({ ...base, SMTP_PORT: '465' })!.secure).toBe(true);
    expect(readMailConfig({ ...base, SMTP_PORT: '465', SMTP_SECURE: 'false' })!.secure).toBe(false);
    expect(readMailConfig({ ...base, SMTP_PORT: '2525', SMTP_SECURE: 'TRUE' })!.secure).toBe(true);
  });
  it('credenciales completas o ninguna; puerto válido', () => {
    expect(readMailConfig({ ...base, SMTP_USER: 'u', SMTP_PASS: 'p' })).toMatchObject({ user: 'u', pass: 'p' });
    expect(readMailConfig({ ...base, SMTP_USER: 'u' })).toBeNull();
    expect(readMailConfig({ ...base, SMTP_PASS: 'p' })).toBeNull();
    for (const port of ['0', '70000', 'abc', '25.5']) expect(readMailConfig({ ...base, SMTP_PORT: port })).toBeNull();
  });
});

describe('sendMail', () => {
  it('sin configuración no envía y devuelve false', async () => {
    let called = false;
    const transport: Transport = { sendMail: async () => { called = true; } };
    expect(await sendMail(MAIL, { env: {}, transport })).toBe(false);
    expect(called).toBe(false);
  });
  it('envía con el remitente configurado', async () => {
    const sent: unknown[] = [];
    const transport: Transport = { sendMail: async (m) => { sent.push(m); } };
    expect(await sendMail(MAIL, { env: base, transport })).toBe(true);
    expect(sent).toEqual([{ from: base.SMTP_FROM, ...MAIL }]);
  });
  it('si el servidor rechaza, devuelve false sin lanzar', async () => {
    const transport: Transport = { sendMail: async () => { throw new Error('550 rejected'); } };
    expect(await sendMail(MAIL, { env: base, transport })).toBe(false);
  });
});
