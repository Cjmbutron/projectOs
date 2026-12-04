import type { ReactNode } from 'react';

/** Encabezado de pantalla: título, línea de contexto opcional y acciones a la derecha. */
export function PageHead({ title, sub, back, actions }: { title: string; sub?: ReactNode; back?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="pagehead">
      {back && <div className="crumb">{back}</div>}
      <div className="pagehead-row">
        <div><h1>{title}</h1>{sub && <p className="sub">{sub}</p>}</div>
        {actions && <div className="pagehead-actions">{actions}</div>}
      </div>
    </header>
  );
}
