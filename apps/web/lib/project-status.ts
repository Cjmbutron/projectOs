export const PROJECT_STATUS_LABEL: Record<string, string> = {
  draft: 'Borrador', proposed: 'Propuesto', approved: 'Aprobado', planning: 'En planificación', executing: 'En ejecución',
  on_hold: 'En pausa', closing: 'En cierre', closed: 'Cerrado', cancelled: 'Cancelado',
};
export const projectStatusLabel = (s: string) => PROJECT_STATUS_LABEL[s] ?? s;

/** Proyectos que ya terminaron su vida activa: salen de la lista principal y van a «Finalizados». */
export const FINISHED_STATUSES = ['closed', 'cancelled'] as const;
export const isFinished = (status: string) => (FINISHED_STATUSES as readonly string[]).includes(status);
