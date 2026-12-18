import Link from 'next/link';
import { ForgotPasswordForm } from '@/components';

export default function ForgotPassword() {
  return (
    <main className="narrow card">
      <h1>Restablecer contraseña</h1>
      <p>Escribe el correo de tu cuenta y te enviamos un enlace para elegir una contraseña nueva.</p>
      <ForgotPasswordForm />
      <p><Link href="/login">Volver a iniciar sesión</Link></p>
    </main>
  );
}
