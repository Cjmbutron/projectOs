'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { messageFor } from '@/lib/errors';
import { decodeUpload } from '@/lib/import/decode';

async function post(url: string, body?: unknown) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, data };
}

export function AuthForm({ mode, next }: { mode: 'login' | 'signup'; next: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setError(''); setInfo('');
    const f = new FormData(e.currentTarget);
    const body = mode === 'login'
      ? { email: f.get('email'), password: f.get('password') }
      : { email: f.get('email'), password: f.get('password'), displayName: f.get('displayName'), acceptedTerms: f.get('terms') === 'on' };
    const { ok, data } = await post(`/api/auth/${mode}`, body);
    setBusy(false);
    if (!ok) {
      const secs = typeof data.retryAfterSeconds === 'number' ? ` (${Math.ceil(data.retryAfterSeconds / 60)} min)` : '';
      return setError(messageFor(data.error as string) + (data.error === 'account_locked' ? secs : ''));
    }
    if (mode === 'login') { router.replace(next); router.refresh(); }
    else setInfo('Revisa tu correo para confirmar la cuenta.');
  }
  return (
    <form onSubmit={submit}>
      {mode === 'signup' && (<><label htmlFor="displayName">Nombre</label><input id="displayName" name="displayName" required maxLength={120} autoComplete="name" /></>)}
      <label htmlFor="email">Correo</label><input id="email" name="email" type="email" required autoComplete="email" />
      <label htmlFor="password">Contraseña{mode === 'signup' ? ' (mínimo 12 caracteres)' : ''}</label>
      <input id="password" name="password" type="password" required minLength={mode === 'signup' ? 12 : 1} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
      {mode === 'signup' && (<label style={{display:'flex',gap:8,alignItems:'center'}}><input type="checkbox" name="terms" style={{width:'auto'}} required /> Acepto los términos y la política de privacidad</label>)}
      <button disabled={busy}>{mode === 'login' ? 'Entrar' : 'Crear cuenta'}</button>
      {error && <p className="err" role="alert">{error}</p>}
      {info && <p className="okmsg">{info}</p>}
    </form>
  );
}

export function RecalcButton({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null);
  async function run() {
    setBusy(true); setMsg(null);
    const { ok, data } = await post(`/api/projects/${projectId}/recalculate`);
    setBusy(false);
    if (!ok) return setMsg({ text: data.message ? String(data.message) : messageFor(data.error as string), bad: true });
    setMsg({ text: `Calculado: ${String(data.activityCount)} actividades.`, bad: false });
    router.refresh();
  }
  return (<div><button onClick={run} disabled={busy}>Recalcular cronograma</button>
    {msg && <p className={msg.bad ? 'err' : 'okmsg'} role="status">{msg.text}</p>}</div>);
}

export function LogoutButton() {
  const router = useRouter();
  return <button className="secondary" style={{marginTop:0}} onClick={async () => { await post('/api/auth/logout'); router.replace('/login'); router.refresh(); }}>Salir</button>;
}

export function ImportCsv({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ line: number; message: string }[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [msg, setMsg] = useState('');
  const [pasted, setPasted] = useState('');
  async function send(text: string) {
    setErrors([]); setMsg(''); setWarnings([]);
    if (text.length > 1_000_000) return setErrors([{ line: 0, message: 'El texto supera 1 MB.' }]);
    setBusy(true);
    const { ok, data } = await post(`/api/projects/${projectId}/import`, { csv: text });
    setBusy(false);
    if (ok) {
      const groups = typeof data.groups === 'number' ? ` y ${String(data.groups)} grupo(s) de la WBS${Number(data.groupsReused) > 0 ? ` (${String(data.groupsReused)} ya existían)` : ''}` : '';
      setMsg(`Importadas ${String(data.activities)} actividades${groups} y ${String(data.dependencies)} dependencias. Recalcula el cronograma.`);
      if (Array.isArray(data.warnings)) setWarnings(data.warnings as string[]);
      setPasted('');
      router.refresh();
      return;
    }
    if (Array.isArray(data.errors)) return setErrors(data.errors as { line: number; message: string }[]);
    setErrors([{ line: 0, message: messageFor(data.error as string) }]);
  }
  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 1_000_000) { setErrors([{ line: 0, message: 'El archivo supera 1 MB.' }]); return; }
    await send(decodeUpload(new Uint8Array(await file.arrayBuffer())));
  }
  return (
    <div>
      <p className="hint">
        Columnas: <strong>id</strong>, <strong>nombre</strong>, <strong>duracion</strong> (días hábiles; 0 = hito) y <strong>predecesoras</strong> (opcional, separadas por «|»; por ejemplo «2|3SS+2»).{' '}
        <a href="/api/plantillas/actividades" download>Descargar plantilla</a> y borra las filas de ejemplo antes de cargarla.
      </p>
      <label htmlFor="csv">Archivo CSV (actividades, o esquema con WBS)</label>
      <input id="csv" type="file" accept=".csv,.tsv,.txt,text/csv,text/plain,text/tab-separated-values" onChange={onFile} disabled={busy} />
      <p className="hint">
        <strong>Con estructura WBS:</strong> si la primera columna es un código de esquema (1, 1.1, 1.1.1…) seguido del nombre, las filas con hijas se crean como grupos de la WBS y las demás como actividades.
        Columnas: <strong>edt</strong> y <strong>nombre</strong>; opcionales: <strong>duracion</strong>, <strong>predecesoras</strong> (por código; un grupo vale para todas sus actividades, por ejemplo «1.1» o «1.2FS+14») y <strong>tipo</strong> (grupo, actividad o hito). Sin duración, cada actividad queda con 1 día y las que empiezan con «Fin» son hitos.{' '}
        <a href="/api/plantillas/esquema" download>Descargar plantilla con WBS</a>.
        Puedes pegar el texto directamente desde Excel o MS Project:
      </p>
      <label htmlFor="outline">Texto pegado (código, nombre…)</label>
      <textarea id="outline" rows={6} value={pasted} onChange={(e) => setPasted(e.target.value)} disabled={busy} placeholder={'1\tFase 1\n1.1\tAnálisis\n1.1.1\tLevantamiento\n1.1.2\tFin del análisis'} />
      <button type="button" className="secondary" onClick={() => send(pasted)} disabled={busy || pasted.trim() === ''}>Importar texto pegado</button>
      {msg && <p className="okmsg" role="status">{msg}</p>}
      {warnings.length > 0 && (
        <ul className="hint" role="status">{warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
      )}
      {errors.length > 0 && (
        <ul className="err" role="alert">
          {errors.map((er, i) => <li key={i}>{er.line ? `Línea ${er.line}: ` : ''}{er.message}</li>)}
        </ul>
      )}
    </div>
  );
}

/** «¿Olvidaste tu contraseña?»: pide el correo con el enlace. La respuesta no revela si el correo existe. */
export function ForgotPasswordForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setError('');
    const { ok, data } = await post('/api/auth/password-reset', { email: new FormData(e.currentTarget).get('email') });
    setBusy(false);
    if (!ok) return setError(messageFor((data.error as string) ?? 'other'));
    setSent(true);
  }
  if (sent) return <p className="okmsg" role="status">Si ese correo tiene cuenta, te enviamos un enlace para elegir una contraseña nueva. Revisa también la carpeta de spam.</p>;
  return (
    <form onSubmit={submit}>
      <label htmlFor="email">Correo de tu cuenta</label><input id="email" name="email" type="email" required autoComplete="email" />
      <button disabled={busy}>Enviar enlace</button>
      {error && <p className="err" role="alert">{error}</p>}
    </form>
  );
}

/** Cambio de contraseña: en «Mi cuenta» pide la actual; en «/restablecer» (sesión del enlace del correo) no. */
export function ChangePasswordForm({ mode }: { mode: 'change' | 'reset' }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true); setError('');
    const f = new FormData(form);
    const { ok, data } = await post('/api/auth/password-change', { mode, current: f.get('current'), next: f.get('next'), confirm: f.get('confirm') });
    setBusy(false);
    if (!ok) {
      const secs = typeof data.retryAfterSeconds === 'number' ? ` (${Math.ceil(data.retryAfterSeconds / 60)} min)` : '';
      return setError(messageFor((data.error as string) ?? 'other') + (data.error === 'account_locked' ? secs : ''));
    }
    form.reset(); setDone(true);
    if (mode === 'reset') { router.replace('/projects'); router.refresh(); }
  }
  return (
    <form onSubmit={submit}>
      {mode === 'change' && (<><label htmlFor="current">Contraseña actual</label><input id="current" name="current" type="password" required autoComplete="current-password" maxLength={256} /></>)}
      <label htmlFor="next">Contraseña nueva (mínimo 12 caracteres)</label>
      <input id="next" name="next" type="password" required minLength={12} maxLength={256} autoComplete="new-password" />
      <label htmlFor="confirm">Repite la contraseña nueva</label>
      <input id="confirm" name="confirm" type="password" required minLength={12} maxLength={256} autoComplete="new-password" />
      <button disabled={busy}>{mode === 'change' ? 'Cambiar contraseña' : 'Guardar contraseña'}</button>
      {error && <p className="err" role="alert">{error}</p>}
      {done && mode === 'change' && <p className="okmsg" role="status">Contraseña actualizada.</p>}
    </form>
  );
}
