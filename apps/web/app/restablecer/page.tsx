import Link from 'next/link';
import { ChangePasswordForm } from '@/components';

/** Destino del enlace del correo: el enlace ya inició sesión, aquí solo se elige la contraseña nueva. */
export default function ResetPassword() {
  return (
    <main className="narrow card">
      <h1>Elige tu contraseña nueva</h1>
      <ChangePasswordForm mode="reset" />
      <p><Link href="/login">Cancelar</Link></p>
    </main>
  );
}
