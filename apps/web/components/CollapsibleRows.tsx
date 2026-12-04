  'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/**
 * Plegado de grupos de la WBS en la tabla de actividades.
 * Cada botón `[data-toggle=<grupo>]` pliega o despliega el grupo; las filas llevan `data-anc` con la lista
 * de grupos que las contienen y se ocultan si alguno está plegado. El estado se guarda en sessionStorage.
 */
export function CollapsibleRows({ projectId, keys, children }: { projectId: string; keys: string[]; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const collapsed = useRef<Set<string>>(new Set());
  const storeKey = `pos-collapsed-${projectId}`;

  const apply = () => {
    const el = root.current;
    if (!el) return;
    el.querySelectorAll<HTMLElement>('tr[data-anc]').forEach((tr) => {
      const anc = (tr.dataset.anc ?? '').split(' ').filter(Boolean);
      tr.hidden = anc.some((k) => collapsed.current.has(k));
    });
    el.querySelectorAll<HTMLElement>('[data-toggle]').forEach((b) => {
      b.setAttribute('aria-expanded', collapsed.current.has(b.dataset.toggle ?? '') ? 'false' : 'true');
    });
  };
  const save = () => { try { sessionStorage.setItem(storeKey, JSON.stringify([...collapsed.current])); } catch { /* sin almacenamiento */ } };

  useEffect(() => {
    try { const raw = sessionStorage.getItem(storeKey); if (raw) collapsed.current = new Set(JSON.parse(raw) as string[]); } catch { /* ignorar */ }
    apply();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(apply); // vuelve a aplicar tras cada render (p. ej. al guardar un dato)

  const onClick = (e: React.MouseEvent) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-toggle]');
    if (!b) return;
    const k = b.dataset.toggle ?? '';
    if (collapsed.current.has(k)) collapsed.current.delete(k); else collapsed.current.add(k);
    save(); apply();
  };
  const all = (fold: boolean) => { collapsed.current = fold ? new Set(keys) : new Set(); save(); apply(); };

  return (
    <div ref={root} onClick={onClick}>
      {keys.length > 0 && (
        <div className="fold-bar">
          <button type="button" className="secondary" onClick={() => all(true)}>Plegar todos los grupos</button>
          <button type="button" className="secondary" onClick={() => all(false)}>Desplegar todos</button>
        </div>
      )}
      {children}
    </div>
  );
}
