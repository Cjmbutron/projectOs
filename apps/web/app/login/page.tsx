import Link from 'next/link';
import { AuthForm } from '@/components';
import { safeNext } from '@/lib/auth/redirect';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams;
  return (
    <main className="narrow card">
      <h1>Iniciar sesión</h1>
      {sp.error === 'reset' && <p className="okmsg">Si el correo existe, te enviamos un enlace para restablecer la contraseña.</p>}
      {sp.error === 'confirm' && <p className="err">El enlace no es válido o expiró.</p>}
      <AuthForm mode="login" next={safeNext(sp.next, '/projects')} />
      <p><Link href="/olvide-contrasena">¿Olvidaste tu contraseña?</Link></p>
      <p>¿Sin cuenta? <Link href={sp.next ? `/signup?next=${encodeURIComponent(safeNext(sp.next, '/projects'))}` : '/signup'}>Regístrate</Link></p>
    </main>
  );
}
