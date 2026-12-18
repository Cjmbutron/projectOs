import Link from 'next/link';
import { AuthForm } from '@/components';
import { safeNext } from '@/lib/auth/redirect';

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const sp = await searchParams;
  const next = safeNext(sp.next, '/projects');
  const toLogin = next === '/projects' ? '/login' : `/login?next=${encodeURIComponent(next)}`;
  return (
    <main className="narrow card">
      <h1>Crear cuenta</h1>
      {next.startsWith('/invitaciones/') && <p className="hint">Regístrate con el mismo correo al que llegó la invitación.</p>}
      <AuthForm mode="signup" next={next} />
      <p>¿Ya tienes cuenta? <Link href={toLogin}>Entra</Link></p>
    </main>
  );
}
