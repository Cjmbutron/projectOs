export const PROJECT_STATUS_LABEL: Record<string, string> = {
  draft: 'Borrador', proposed: 'Propuesto', approved: 'Aprobado', planning: 'En planificación', executing: 'En ejecución',
  on_hold: 'En pausa', closing: 'En cierre', closed: 'Cerrado', cancelled: 'Cancelado',
};
export const projectStatusLabel = (s: string) => PROJECT_STATUS_LABEL[s] ?? s;
