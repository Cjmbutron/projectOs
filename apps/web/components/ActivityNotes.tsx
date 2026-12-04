import { MAX_NOTE, type NoteView } from '@/lib/notes';

type Act = (fd: FormData) => void | Promise<void>;
export type ActivityNote = NoteView & { canEdit: boolean; canDelete: boolean };

/**
 * Notas de una actividad en la pantalla del proyecto (las mismas del tablero). Los formularios llevan `from=project`
 * para que, al guardar, la persona vuelva a esta pantalla y a esta actividad.
 */
export function ActivityNotes({ projectId, activityId, activityName, notes, canAdd, open, actions }: {
  projectId: string; activityId: string; activityName: string; notes: ActivityNote[]; canAdd: boolean; open: boolean;
  actions: { add: Act; edit: Act; remove: Act };
}) {
  if (notes.length === 0 && !canAdd) return null;
  const hidden = (note?: string) => (
    <>
      <input type="hidden" name="project" value={projectId} /><input type="hidden" name="activity" value={activityId} />
      <input type="hidden" name="from" value="project" />{note && <input type="hidden" name="note" value={note} />}
    </>
  );
  return (
    <details className="notes" open={open}>
      <summary>Notas ({notes.length})</summary>
      <ul className="note-list">
        {notes.map((n) => (
          <li key={n.id} className="note">
            <div className="note-head"><strong>{n.author}</strong><span>{n.when}{n.edited ? ' · editada' : ''}</span></div>
            <p className="note-body">{n.body}</p>
            {(n.canEdit || n.canDelete) && (
              <div className="note-actions">
                {n.canEdit && (
                  <details className="note-edit">
                    <summary>Editar</summary>
                    <form action={actions.edit}>
                      {hidden(n.id)}
                      <label className="sr-only" htmlFor={`pne-${n.id}`}>Editar nota</label>
                      <textarea id={`pne-${n.id}`} name="body" defaultValue={n.body} rows={3} maxLength={MAX_NOTE} required />
                      <button className="secondary">Guardar</button>
                    </form>
                  </details>
                )}
                {n.canDelete && (
                  <form action={actions.remove}>
                    {hidden(n.id)}
                    <button className="secondary danger" aria-label={`Eliminar nota de ${n.author}`}>Eliminar</button>
                  </form>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      {canAdd && (
        <form action={actions.add} className="note-new">
          {hidden()}
          <label className="sr-only" htmlFor={`pnn-${activityId}`}>Nueva nota en {activityName}</label>
          <textarea id={`pnn-${activityId}`} name="body" rows={3} maxLength={MAX_NOTE} placeholder="Escribe una nota para el equipo…" required />
          <button>Agregar nota</button>
        </form>
      )}
    </details>
  );
}
