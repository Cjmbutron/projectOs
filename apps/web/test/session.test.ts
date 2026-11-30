import { describe, expect, it, vi } from 'vitest';
import { getAuthUser } from '@/lib/supabase/session';

const client = (claims: unknown) => ({ auth: { getClaims: vi.fn().mockResolvedValue({ data: claims === undefined ? null : { claims } }) } }) as never;

describe('getAuthUser', () => {
  it('usa las claims: id y correo', async () => expect(await getAuthUser(client({ sub: 'u1', email: 'a@b.c' }))).toEqual({ data: { user: { id: 'u1', email: 'a@b.c' } } }));
  it('sin correo en el token', async () => expect((await getAuthUser(client({ sub: 'u1' }))).data.user).toEqual({ id: 'u1', email: null }));
  it('sin sesión', async () => {
    expect((await getAuthUser(client(undefined))).data.user).toBeNull();
    expect((await getAuthUser(client({}))).data.user).toBeNull();
  });
  it('no llama a getUser (red)', async () => {
    const c = { auth: { getClaims: vi.fn().mockResolvedValue({ data: { claims: { sub: 'u' } } }), getUser: vi.fn() } };
    await getAuthUser(c as never);
    expect(c.auth.getUser).not.toHaveBeenCalled();
  });
});
