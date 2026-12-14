# Guía de pruebas manuales (entregas 10 a 34)

Para probar en **tu Supabase real** lo que hasta ahora solo se probó con un reemplazo local. Marca cada punto y
anota lo que falle (pantalla, qué hiciste, mensaje exacto). Con eso se corrige rápido.

## 0. Preparación
1. Aplica las migraciones que falten: `DATABASE_URL='…' scripts/apply-migrations.sh --list` (muestra pendientes).
   Si ya aplicaste a mano hasta la 1900, una sola vez: `… scripts/apply-migrations.sh --baseline 1900`; después `… scripts/apply-migrations.sh`.
   Usa la conexión directa (puerto 5432).
2. `apps/web/.env.local` con `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`; `npm ci && npm run dev -w apps/web`.
3. Ten **dos usuarios** en la misma organización (uno owner/PM y otro miembro) y, si puedes, un tercero invitado externo.

## 1. Gantt (entregas 10, 16–18) — `/projects/<id>/gantt`
- [ ] Se ven las barras, la ruta crítica y las dependencias.
- [ ] Arrastrar una barra a la derecha: se recalcula y la actividad queda con «no empezar antes de». Hacia la izquierda no debe adelantarla.
- [ ] Redimensionar una barra cambia su duración en días laborables (con el ratón y con Mayús+flechas).
- [ ] «Crear dependencia»: elige predecesora y sucesora, prueba FS/SS/FF/SF; un ciclo debe rechazarse con mensaje.
- [ ] Como miembro sin permiso de edición, el Gantt es de solo lectura.

### Dependencias por actividad (entrega 31) — `/projects/<id>`, sección «Dependencias»
- [ ] Cada actividad aparece numerada («3. Nombre») y se abre para ver sus predecesoras y sucesoras.
- [ ] «Agregar predecesora» y «Agregar sucesora»: la lista no ofrece la propia actividad, las ya relacionadas ni las que crearían un ciclo.
- [ ] Cambia el tipo o el desfase de una dependencia y guarda; después de recalcular, las fechas cambian como corresponde.
- [ ] Tras agregar, cambiar o quitar, el panel de esa actividad sigue abierto.
- [ ] Como miembro sin permiso de edición, ves las dependencias pero no los formularios.

### Estilo oscuro y barra lateral (entrega 32) — todas las pantallas internas
- [ ] Barra lateral con Proyectos, Mis actividades, Recursos y Carga semanal; la sección actual aparece resaltada (en Carga semanal, solo ella).
- [ ] Cabecera con tu correo y «Salir»; «Salir» te devuelve a `/login`.
- [ ] En el móvil (o ventana estrecha) la barra se oculta y se abre con «Menú»; se cierra al navegar.
- [ ] Insignias de salud con texto (Verde/Ámbar/Rojo/Sin datos) legibles sobre el fondo oscuro.
- [ ] El Gantt se ve bien: barras, ruta crítica en rojo, dependencias, fines de semana y la barra seleccionada.
- [ ] Formularios: los campos se distinguen del fondo y el foco con teclado se ve (Tab).
- [ ] (Entrega 33) En `/projects`: tarjetas de Proyectos, En riesgo, Avance medio y Mis actividades vencidas; las cifras coinciden con la lista y con «Mis actividades».
- [ ] Mensajes de error y de éxito en recuadros; tablas con botones alineados; en móvil las tablas se desplazan lateralmente y ya no ocultan columnas.
- [ ] Anota cualquier texto ilegible, color que no se distinga o pantalla que se vea «sin estilo».

### Tablero Kanban (entrega 34) — `/projects/<id>/board`
- [ ] Las actividades aparecen en Sin iniciar, En curso y Terminada según su estado, con porcentaje, fechas y responsable.
- [ ] Arrastrar una tarjeta a otra columna cambia su estado; también con el selector «Mover» (sirve con teclado). Comprueba que el avance del proyecto se actualiza.
- [ ] «En curso» registra 1 % si venía de Sin iniciar y 99 % si venía de Terminada.
- [ ] Un hito no se puede mover a En curso (no aparece la opción).
- [ ] Como colaborador solo mueves tus actividades; las demás no se pueden arrastrar. En un proyecto cerrado nada se mueve.
- [ ] Vencidas y «Vence pronto» se ven con su insignia.

### Grupos de la WBS como predecesora o sucesora (entrega 45) — `/projects/<id>`, sección «Dependencias»
1. Abre una actividad: en «Nueva predecesora» y «Nueva sucesora» el selector tiene, al final, el bloque «Grupos de la WBS (todas sus actividades)» con «Grupo 2 · Nombre (N)», donde N es cuántas actividades se relacionarían (incluye subgrupos).
2. Elige un grupo, tipo y desfase y agrega: se crea una dependencia por cada actividad del grupo (grupo predecesor: cada una → la actividad abierta; grupo sucesor: la abierta → cada una). Aparece un aviso verde con el número creado y las omitidas.
3. Se omiten las ya relacionadas, las que crearían un ciclo y la propia actividad. Un grupo sin ninguna relacionable no aparece en la lista.
4. Las dependencias creadas son normales (se pueden editar o quitar una a una). Si luego agregas actividades al grupo, no se relacionan solas: vuelve a agregar el grupo. Recalcula el cronograma.

### Rendimiento de pantallas, segunda parte (entrega 52)
1. Sin cambios visibles en la matriz RACI, Recursos y Carga semanal: solo cargan sus consultas a la vez.
2. Sin sesión te sigue llevando a «login»; sin organización, a «onboarding»; un proyecto inexistente, a «no encontrado».

### Rendimiento de pantallas (entrega 51)
1. Sin cambios visibles: Gantt, Líneas base, Tablero y la lista de Proyectos muestran lo mismo que antes.
2. Las consultas independientes salen a la vez (antes iban una tras otra), así que cada carga y cada redirección tras guardar debe sentirse más ágil, sobre todo si hay distancia entre las regiones de Vercel y Supabase.
3. Un proyecto que no existe o que no puedes ver sigue mostrando «no encontrado»; una organización sin proyectos sigue llevando a «onboarding».

### Notas en la lista de actividades (entrega 50) — `/projects/<id>`
1. Bajo el nombre de cada actividad aparece «Notas (N)» (si hay notas o puedes escribir). Son las mismas notas del tablero: lo que escribes aquí se ve en la tarjeta y al revés.
2. Agrega, edita y borra una nota: al guardar vuelves a esta pantalla, a la fila de esa actividad, con sus notas abiertas. Las reglas no cambian: escriben PM, líder técnico y colaborador; cada quien edita y borra las suyas; PM y líder técnico borran cualquiera; proyecto cerrado es solo lectura.
3. En el tablero, las notas siguen volviendo al tablero.

### Copiar el calendario de otro proyecto (entrega 49) — `/projects/<id>/calendar`
1. Con permiso de edición y al menos otro proyecto en la organización, aparece la tarjeta «Copiar de otro proyecto».
2. Elige el origen y «Solo {año}» o «Todos los años» y pulsa «Copiar calendario»: se agregan los feriados y días trabajados que no estén ya y que cambien algo con tu semana laboral (mismas reglas que al agregar a mano). El aviso verde dice cuántos se agregaron, cuántos ya estaban y cuántos no cambian nada.
3. Los nombres se conservan. Repetir la copia no duplica nada («Se agregó 0 día(s)»).
4. Solo se ofrecen proyectos de tu organización; un proyecto cerrado deja el calendario de solo lectura. Tras copiar, recalcula el cronograma desde la pantalla del proyecto.

### Gantt: avance y terminadas (entrega 48) — `/projects/<id>/gantt`
1. Las barras de actividades al 100 % y los hitos cumplidos se ven en verde.
2. Las actividades con avance parcial muestran una franja clara en la parte inferior de la barra, proporcional al % ejecutado.
3. Al pasar el puntero sobre una barra, el texto indica fechas «Mié-25/11/26», el % y si está terminada.
4. Arrastra el borde derecho de una barra con avance: la franja se ajusta mientras arrastras y vuelve a su sitio al soltar o cancelar.
5. La leyenda incluye «Terminada» y «Avance». La tabla y el plan usan el formato de fecha nuevo.

### Fecha límite de los hitos (entrega 47) — requiere aplicar la migración 3000
1. Aplica la migración: `scripts/apply-migrations.sh` (agrega la columna `deadline` en actividades).
2. «Nueva actividad» y «Editar» tienen «Fecha límite del hito (opcional)». Solo se guarda en hitos (duración 0); en una tarea se descarta. Si conviertes un hito en tarea, la fecha límite se borra.
3. Pantalla Hitos: columnas «Fecha límite» y «Margen» (días hábiles entre la fecha calculada y el límite) y la tarjeta «Con límite en riesgo». Estados: Vencido (hoy pasó el límite sin cumplirse), Calculado fuera de plazo (el cronograma lo ubica después del límite), Dentro del plazo, Cumplido a tiempo / tarde.
4. Pantalla del proyecto: un aviso rojo lista los hitos vencidos o fuera de plazo, con enlace a Hitos.
5. Cambiar la fecha límite no marca el cronograma como desactualizado (no lo mueve). Solo quien edita el cronograma puede cambiarla.

### Hitos (entrega 41) — casilla «Es hito» y `/projects/<id>/milestones` (enlace «Hitos →»)
1. «Nueva actividad» y «Editar» tienen la casilla «Es hito»: al marcarla, la duración queda en 0 aunque escribas otra. Desmarcar un hito exige escribir una duración mayor que 0.
2. Un hito solo admite avance 0 % o 100 % («Pendiente»/«Cumplido»). Convertir en hito una actividad con avance entre 1 y 99 % debe ser rechazado.
3. La pantalla Hitos lista las actividades de duración 0 por fecha, con fecha actual, fecha en la última línea base, corrimiento en días hábiles (+ = más tarde) y estado: Cumplido, Atrasado (pendiente con fecha anterior a hoy), Pendiente o Sin fecha.
4. Sin línea base, la columna de línea base muestra «—» y la pantalla lo avisa. Crea una línea base, mueve un hito (p. ej. con una restricción) y recalcula: debe aparecer «+N d».

### Equipo e invitaciones (entrega 67) — requiere aplicar la migración 3300

Nueva sección «Equipo» en la barra lateral.

1. Como owner o administrador, abre «Equipo»: ves a todos los miembros con nombre, correo, tipo, rol y estado; tu fila dice «(tú)» y no tiene botones (no puedes cambiar tu propio rol ni suspenderte).
2. Como PM o miembro común: ves la lista sin correos y sin botones de gestión.
3. **Sin SMTP configurado:** el panel «Invitar a una persona» avisa que se activa al configurar el correo y el formulario está desactivado.
4. **Con SMTP** (variables `SMTP_*` en Vercel, ver `docs/despliegue-vercel.md`): invita a un correo real con rol «Miembro». Debe llegar el correo con el enlace; en «Invitaciones» aparece «Pendiente» con su fecha de vencimiento.
5. «Reenviar» manda un enlace nuevo y el anterior deja de valer; «Revocar» lo anula.
6. Con la persona invitada: abre el enlace. Si no tiene sesión, la lleva a iniciar sesión y vuelve al enlace. Si no tiene cuenta, debe registrarse con ese mismo correo, confirmarlo y abrir de nuevo el enlace. El botón «Aceptar invitación» la une a la organización; con otro correo o un enlace vencido muestra «La invitación no es válida…».
7. Cambia el rol de un miembro y suspéndelo/reactívalo: un suspendido ya no entra a la organización.
8. Un rol «Invitado externo» crea un miembro externo (solo verá los proyectos a los que lo agregues; la asignación por proyecto llega en la entrega 68).
9. Con un correo que ya es miembro: «Esa persona ya es miembro de la organización». Si el servidor SMTP rechaza el envío: «No se pudo enviar el correo…» y la invitación no queda creada.

### Importar actividades con estructura WBS (entrega 63) — requiere aplicar la migración 3200

Prepara un archivo con tu esquema numerado (puede ser el texto copiado desde Excel o MS Project). Hay un ejemplo real de 72 filas en `apps/web/test/fixtures/esquema-ejemplo.txt`.

1. En un proyecto vacío abre «Importar actividades desde CSV» y pega el esquema en «Texto pegado»; pulsa «Importar texto pegado».
2. Resultado esperado con el ejemplo: «Importadas 59 actividades y 13 grupo(s) de la WBS y 0 dependencias», con tres avisos: 53 actividades con 1 día, 6 filas «Fin…» como hitos y las filas dudosas 1.3.1.3 y 1.3.1.5.
3. En «WBS y entregables» aparece el árbol con los grupos y en la lista del proyecto cada actividad bajo su grupo, en el orden del archivo. Los códigos de la WBS los asigna el sistema (no coinciden con los del archivo porque las actividades no llevan código).
4. Vuelve a importar el mismo texto: los grupos existentes se reutilizan por nombre («13 ya existían») y las actividades se agregan de nuevo (la importación no actualiza).
5. Con un archivo CSV de columnas `edt;nombre;duracion;predecesoras;tipo` comprueba que la duración, las predecesoras (por código EDT) y `tipo` = grupo/hito se respetan.
6. Errores: un código mal escrito (por ejemplo «A»), un código repetido o una predecesora inexistente muestran la línea y no se guarda nada.
7. La plantilla de actividades de siempre (columnas id, nombre, duracion) sigue funcionando igual.
8. Un colaborador (sin permiso de edición) recibe «No tienes permiso» y no se crea nada.
10. (Entrega 65) Grupos como predecesora: usa `apps/web/test/fixtures/esquema-grupos.txt` (tu ejemplo ROLA). Al importarlo deben entrar 5 grupos, 10 actividades y 14 dependencias; «Firma balance inicial» queda con 4 predecesoras (las actividades de la Fase 1) y «Acompañamiento primer cierre de mes» con 3 (las de la Fase 2, con 14 días de desfase). Aviso: «Se crearon 7 dependencia(s) a partir de grupos…». «1.1.1.1FS +5» (con espacio) se entiende como FS con 5 días.
11. Un grupo que depende de una actividad suya (por ejemplo «1.2» con predecesora «1.2.1») se rechaza con «comparten actividades».
12. (Entrega 66) Subir archivo: guarda `esquema-grupos.txt` o tu esquema desde Excel como «CSV (delimitado por comas)» (codificación de Windows) y también como «CSV UTF-8»; ambos se suben con «Archivo CSV» (acepta .csv, .tsv y .txt) y los acentos y la «ñ» deben verse bien en los nombres.
9. (Entrega 64) En el mismo panel, «Descargar plantilla con WBS» baja `plantilla-actividades-con-wbs.csv`: ábrelo en Excel (acentos y columnas correctos) y súbelo tal cual; deben entrar 5 grupos, 6 actividades (2 hitos) y 3 dependencias, sin avisos.

### Riesgos en el resumen del proyecto (entrega 62) — requiere la migración 3100

1. En la pantalla principal de un proyecto con al menos un riesgo activo, el resumen de avance muestra «Riesgos de nivel alto» con el total de activos (y vencidos si los hay), junto a «Hitos con fecha en riesgo».
2. Sin riesgos activos el indicador no aparece. Cierra el último riesgo activo: tras recargar desaparece.
3. Un usuario cliente/externo no ve el indicador.

### Riesgos en la lista de proyectos (entrega 61) — requiere la migración 3100

1. Con al menos un riesgo activo (abierto o en mitigación) en cualquier proyecto, `/projects` muestra una tarjeta «Riesgos de nivel alto» con el total de activos y, si hay, los vencidos. Sin riesgos activos la tarjeta no aparece.
2. La tabla tiene una columna «Riesgos»: «N activos» y, si corresponde, «N altos» en rojo. Proyectos sin riesgos activos muestran «—».
3. Cierra un riesgo alto en el proyecto: la cuenta baja al recargar. Un riesgo «Ocurrió» o «Cerrado» no cuenta.
4. Entra con un usuario cliente/externo: no debe ver cifras de riesgos (la base solo los entrega a miembros internos).

### Registro de riesgos (entrega 60) — requiere aplicar la migración 3100

Antes: `scripts/apply-migrations.sh` para aplicar `3100_project_risks.sql` en tu Supabase.

- [ ] En el proyecto aparece la pestaña «Riesgos». Con «Registrar riesgo» agrega uno: título, probabilidad e impacto de 1 a 5, estado, respuesta, responsable (solo miembros del proyecto), fecha límite y plan de mitigación.
- [ ] Cada riesgo recibe un código R-01, R-02… propio del proyecto y un nivel: 15 a 25 alto, 8 a 14 medio, 1 a 7 bajo.
- [ ] La matriz de calor 5×5 cuenta solo los riesgos abiertos o en mitigación; al cerrar uno o marcar que «Ocurrió», sale de la matriz.
- [ ] Arriba se ven riesgos activos, con nivel alto, con fecha vencida y los que ocurrieron.
- [ ] «Editar» cambia cualquier campo; «Eliminar riesgo» lo borra. Un colaborador edita los suyos o los que tiene como responsable; el PM y el líder técnico editan y borran cualquiera.
- [ ] Un visor interno ve el registro pero no puede escribir; un cliente o externo no ve la pestaña con datos.
- [ ] En un proyecto cerrado el registro es de solo lectura.
- [ ] El «Informe» imprimible incluye la sección «Riesgos activos», ordenada de mayor a menor nivel.

### Velocidad de WBS, Calendario y Mis actividades (entrega 59)

- [ ] WBS, Calendario y Mis actividades abren sin cambios visibles y algo más rápido (una ida a la base de datos menos en cada una).
- [ ] Mis actividades: cada bloque sigue mostrando «código · nombre» del proyecto; si alguno aparece solo como «Proyecto», avísame.
- [ ] Calendario: la lista «Copiar de otro proyecto» sigue mostrando solo proyectos de la misma organización.

### Informe imprimible y plantilla de actividades (entrega 58)

- [ ] En «Importar actividades desde CSV» aparece «Descargar plantilla»: baja `plantilla-actividades.csv`. Se abre en Excel en columnas (id, nombre, duracion, predecesoras) con 5 filas de ejemplo.
- [ ] Borra las filas de ejemplo, escribe tus actividades (duración 0 = hito; predecesoras separadas por «|», por ejemplo `2|3SS+2`), guarda como CSV y cárgala: se importan actividades y dependencias; luego recalcula el cronograma.
- [ ] Nueva pestaña «Informe» en el proyecto: resumen (ejecutado, planificado, desviación, terminadas, en curso, atrasadas), avance por grupo de la WBS, hitos, actividades atrasadas, próximos 14 días, detalle y espacio de observaciones y firmas.
- [ ] «Imprimir o guardar como PDF» abre el diálogo del navegador; elige tamaño A4 y «Guardar como PDF». El PDF sale en fondo blanco, sin menús ni botones.
- [ ] El resto de pantallas también se imprimen limpias (Ctrl+P): Cronograma, Gantt, Hitos, Calendario, RACI, WBS, Líneas base, Carga semanal. Los paneles plegados salen plegados: ábrelos antes de imprimir si quieres su contenido.

### Plegado de grupos WBS, secciones plegables y entregables (entrega 57)

- [ ] En el cronograma, cada encabezado de grupo de la WBS tiene una flecha: al pulsarla se ocultan sus actividades y subgrupos; al volver a pulsarla se muestran. Plegar un grupo padre oculta también los hijos.
- [ ] Los botones «Plegar todos los grupos» y «Desplegar todos» actúan sobre toda la tabla; al recargar la página se conserva lo plegado (mientras no cierres la pestaña).
- [ ] Guardar un avance o editar una actividad no despliega de nuevo los grupos plegados.
- [ ] «Recursos asignados» y «Dependencias» están plegados como «Importar actividades desde CSV»; el título de Recursos indica cuántas asignaciones hay y si hay sobreasignación. Al volver de agregar una dependencia, el panel de Dependencias se abre solo.
- [ ] WBS: «Estructura de desglose» y «Entregables» están plegados, con su cantidad en el título.
- [ ] Entregables: los estados de elaboración y revisión se ven completos, con la lista y el botón «Guardar» en la misma línea.

### Pulido de WBS, Requisitos, Líneas base y Calendario (entrega 55)

- [ ] WBS y entregables: «Agregar nodo» y «Agregar entregable» están plegados bajo sus tablas; se abren con un clic y siguen funcionando igual.
- [ ] Requisitos: «Nuevo requisito» está plegado al final de la lista.
- [ ] Líneas base: «Crear línea base» está plegado arriba; sin líneas base aparece un mensaje que invita a crear la primera.
- [ ] Calendario: «Copiar de otro proyecto», «Agregar un día o un rango» y «Feriados nacionales de Bolivia sugeridos» están plegados; la tabla del año queda a la vista.
- [ ] En cada una, abrir el panel, guardar y comprobar que el resultado es el mismo de antes del rediseño.

### Rediseño del resto de pantallas (entrega 54) — Proyectos, Mis actividades, Recursos, Carga semanal, acceso

- [ ] Proyectos: título con el nombre de la organización, indicadores, insignias de salud, estado en español («En ejecución», «En pausa»…) y mini barra de avance; «Nuevo proyecto» y «Umbrales de salud» están plegados (si falla al crear, el panel se abre con el error).
- [ ] Mis actividades: cada proyecto es un bloque con su tabla, mini barra de avance y plazo vencido en rojo; el botón para mostrar u ocultar terminadas está arriba a la derecha.
- [ ] Recursos: botón «Ver carga semanal»; «Registrar ausencia o vacaciones» y «Nuevo recurso» están plegados.
- [ ] Carga semanal: «Anterior/Siguiente» y las semanas (4, 8, 12, 26) se muestran como segmentos; el aviso de sobreasignación sale en verde o rojo.
- [ ] Iniciar sesión, Crear cuenta y Crear organización: tarjeta centrada con marca; en celular ocupa todo el ancho.
- [ ] En celular las tablas de Proyectos y Mis actividades se apilan como tarjetas.

### Rediseño de la pantalla del proyecto (entrega 53) — todas las pantallas de `/projects/<id>/…`

- [ ] Arriba de cada pantalla del proyecto aparece el nombre con su código y una fila de pestañas (Cronograma, Gantt, Tablero, Hitos, Calendario, RACI, WBS y entregables, Requisitos, Líneas base, Charter); la pestaña actual está subrayada y se puede cambiar de sección con un clic.
- [ ] En el Cronograma, el resumen muestra el avance ejecutado grande, el planificado a hoy, la insignia de desviación y una barra: el relleno es lo ejecutado y la marca «Plan» es dónde debería ir hoy.
- [ ] Debajo de la barra: actividades terminadas («X de Y»), hitos con fecha en riesgo y el rango del plan (con aviso si está desactualizado).
- [ ] «Agregar actividad» y «Importar actividades desde CSV» están plegados; se abren con un clic. «Agregar actividad» solo aparece si puedes editar el cronograma.
- [ ] En la tabla, cada actividad tiene una mini barra de avance (verde si está terminada); los títulos de columna ya no van en mayúsculas.
- [ ] En el celular (ancho ~390 px) las filas se apilan como tarjetas, sin scroll horizontal; las pestañas se desplazan de lado.
- [ ] Con el teclado (Tab) se ve el foco en pestañas, botones y campos.

### Lista de actividades: grupos, fechas y avance (entrega 39) — `/projects/<id>`
1. Las actividades aparecen agrupadas por nodo de la WBS (orden 1, 1.2, 1.10…), con una fila de grupo que muestra cuántas actividades hay, cuántas terminadas y su avance planificado/ejecutado. Las que no tienen nodo van al final en «Sin grupo de la WBS».
2. Dentro de cada grupo van ordenadas por fecha de inicio (luego fin); sin fechas al final. Crear una actividad nueva no la deja al final si sus fechas son anteriores.
3. Columnas «Plan.» (planificado a hoy) y «Ejec.» (ejecutado). Insignia verde «Al día/Adelantado», ámbar «Atrasado 1–9 pts», roja «Atrasado ≥10 pts». Comprueba a mano una actividad: días hábiles transcurridos ÷ días hábiles totales (feriados cuentan como no laborables).
4. Con línea base, el texto bajo el avance dice «sobre las fechas de la línea base vN»; sin ella, «sobre el cronograma actual».
5. Fechas con formato «Mié-25/11/26» en: lista del proyecto, tarjetas del Kanban, Mis actividades, Líneas base (tabla de versiones) y Calendario. Los campos de fecha editables conservan el selector del navegador. El eje del Gantt no cambió.
6. Actividades terminadas (100 %): fila verde con «✓» en la lista y tarjeta verde con «✓» en el Kanban.
8. Jerarquía: si solo hay actividades en el nodo «2.1», igual aparece el encabezado «2» (con los totales de todo lo que contiene) y «2.1» queda sangrado debajo. Las actividades se sangran bajo su nodo.
7. Editar actividad (quien puede editar el cronograma): bajo el nombre, «Editar» abre nombre, duración y grupo de la WBS. Asigna una actividad sin grupo a un nodo y guarda: pasa a ese grupo y se queda en su fila. «(ninguno)» la saca de la WBS. Un miembro sin permiso de cronograma no ve «Editar». Tras cambiar la duración, recalcula el cronograma.

### Notas en las tarjetas del Kanban (entrega 38) — `/projects/<id>/board`
- [ ] Cada tarjeta tiene «Notas (n)». Al abrirla se ven las notas con autor, fecha y hora (en tu zona horaria) y, si puedes escribir, un cuadro para una nota nueva. Con las notas abiertas la tarjeta no se arrastra (para poder seleccionar texto); ciérralas para arrastrar.
- [ ] Agregar una nota: la pantalla vuelve a la misma tarjeta con las notas abiertas. Una nota vacía o de más de 2 000 caracteres muestra un aviso.
- [ ] «Editar» (solo en tus notas) cambia el texto y marca «editada». «Eliminar» borra la tuya; PM y líder técnico pueden borrar cualquiera, pero no editar las ajenas.
- [ ] Un colaborador no ve «Editar» ni «Eliminar» en las notas de otros. Un visor interno lee las notas sin poder escribir.
- [ ] Un cliente o un usuario externo no ve ninguna nota (ni el aviso «Notas»).
- [ ] En un proyecto cerrado o cancelado las notas se leen pero no se agregan, editan ni borran.
- [ ] Si sacas a una persona del proyecto, deja de poder escribir, editar o borrar, pero sus notas quedan.

### Matriz RACI (entrega 37) — `/projects/<id>/raci` (enlace «Matriz RACI →» en el proyecto)
- [ ] Filas = entregables (con su código de la WBS), columnas = miembros del proyecto. Arriba: entregables, con R y A, incompletos y personas.
- [ ] Como PM o líder técnico, elige R, A, A/R, C o I en una o varias celdas de una fila y pulsa «Guardar» de esa fila: el mensaje dice cuántos cambios se guardaron y la insignia pasa de «Falta R y A» a «Completa» cuando hay al menos un R y un A.
- [ ] Un solo A por entregable: darle el A a otra persona mientras alguien más lo tiene muestra el error; quitárselo a la primera y dárselo a la segunda en el mismo guardado sí funciona.
- [ ] Un colaborador o un visor ve la matriz en texto, sin listas desplegables ni botones.
- [ ] Si sacas a un miembro del proyecto, su columna desaparece. En un proyecto cerrado todo queda en solo lectura.
- [ ] «Responsable asignado» (campo del entregable en la WBS) se muestra aparte y no cambia al editar la matriz.

### Calendario y feriados (entrega 36) — `/projects/<id>/calendar` (enlace «Calendario →» en el proyecto)
- [ ] Se ve la lista de feriados y días trabajados del año; el selector de año cambia la lista.
- [ ] Agregar un feriado de un día con nombre: aparece en la lista. Sin nombre no se deja guardar.
- [ ] Agregar un rango (por ejemplo, de viernes a lunes): se guardan solo los días laborables; el mensaje dice cuántos se omitieron por caer en fin de semana.
- [ ] Agregar un «día trabajado excepcional» en un sábado: aparece con su insignia. En un día que ya es laborable se omite.
- [ ] Repetir una fecha ya registrada no la duplica (el mensaje dice cuántas ya estaban).
- [ ] «Feriados nacionales de Bolivia sugeridos»: revisa fechas y nombres contra el decreto del año, corrige las que difieran y guarda los marcados. Los que caen en fin de semana o ya existen vienen sin marcar.
- [ ] Después de guardar, el proyecto muestra el cronograma como desactualizado; al recalcular, las fechas saltan los feriados nuevos.
- [ ] Eliminar un día lo quita. Un colaborador sin permiso de cronograma ve el calendario pero no los formularios. En un proyecto cerrado todo queda en solo lectura.

### Búsqueda global (entrega 35) — cabecera, en cualquier pantalla
- [ ] Pulsa «/» fuera de un campo: el cursor va a la caja de búsqueda. Con 1 carácter dice «Escribe al menos 2 caracteres».
- [ ] Escribe parte del nombre o del código de un proyecto: aparece en «Proyectos». Escribe parte del nombre de una actividad: aparece en «Actividades» con el nombre de su proyecto.
- [ ] Flechas ↑ ↓ cambian el resultado resaltado, Enter lo abre, Escape cierra el panel (y una segunda vez vacía la caja).
- [ ] Un proyecto abre su pantalla; una actividad abre su proyecto con el panel de dependencias de esa actividad desplegado.
- [ ] Busca `%` o `_` solos o dentro de un texto: se toman como caracteres normales, no como comodín.
- [ ] Con otro usuario (p. ej. un externo o de otra organización) no aparecen proyectos que no puede leer; un proyecto en la papelera o archivado no aparece.
- [ ] En el móvil el panel ocupa el ancho de la pantalla y no aparece barra de desplazamiento horizontal.

## 2. Charter, línea base, salud, requisitos (entregas 11–14)
- [ ] `/charter`: no pasa de borrador a propuesto sin objetivos, alcance y al menos un stakeholder.
- [ ] `/baseline`: crear línea base con el cronograma al día; comparar planificado vs. actual.
- [ ] Lista de proyectos: insignia verde/ámbar/rojo (umbrales 2/5 días) y «Sin datos» sin línea base. Mueve una actividad para provocar atraso y recalcula.
- [ ] `/requirements`: el team_lead registra pero **no** aprueba; solo el PM aprueba o rechaza.

## 3. Avance y Mis actividades (entregas 19–20)
- [ ] En el proyecto, registra avance de una actividad (0–100; un hito solo 0 o 100). Cambia el estado y el avance del proyecto.
- [ ] Como responsable de una actividad (sin permiso de edición) puedes reportar **solo** en las tuyas.
- [ ] `/mis-actividades`: ves tus actividades de todos los proyectos, con plazo vencido/próximo, y puedes registrar avance.

## 4. Recursos (entregas 21–29) — `/resources`, `/resources/load`
- [ ] Owner, admin y PM crean/editan/desactivan recursos; un miembro común solo los ve. Un externo no los ve.
- [ ] Vincular una persona a un miembro (el selector no ofrece quien ya está vinculado). Un equipo no admite miembro.
- [ ] En el proyecto: asignar un recurso con % de dedicación. Cualquier miembro interno del proyecto (PM, líder técnico, colaborador) asigna en cualquier actividad; un lector o cliente/stakeholder no.
- [ ] `/resources/load`: horas / capacidad por semana. Asigna más de 100 % a la vez y comprueba «Sobreasignado» (texto, no solo color), y que en la pantalla del proyecto aparezca el aviso de sobreasignación con enlace a la carga semanal.
- [ ] Registra una ausencia de 2 días hábiles: la capacidad de esa semana baja en 2 días de jornada. Una ausencia en fin de semana no cambia nada.
- [ ] Un recurso con asignaciones no se puede eliminar (solo desactivar).

## 3b. Equipo del proyecto (entrega 68) — `/projects/<id>/team`

Requiere aplicar antes `3400_can_manage_project_members.sql` con `scripts/apply-migrations.sh`.

- [ ] En un proyecto aparece la pestaña **Equipo** con la lista de miembros y su rol.
- [ ] Como Project Manager u owner: cambia el rol de alguien y pulsa Guardar → «Rol actualizado».
- [ ] Agrega a alguien de la organización que no esté en el proyecto → aparece en la lista.
- [ ] Quita a una persona → desaparece. Si es el único Project Manager se muestra el aviso.
- [ ] A un miembro externo solo se le ofrecen roles Colaborador, Cliente / interesado y Visor.
- [ ] Como colaborador o visor: ves la lista sin botones y el aviso de solo lectura.
- [ ] «Invitar a un cliente»: sin SMTP el formulario está desactivado; con SMTP llega el correo y, al aceptarlo, la persona ve solo ese proyecto.

## 5. Seguridad (con el usuario externo y el de otra organización)
- [ ] El externo no ve recursos ni la carga; no puede asignar ni editar.
- [ ] Un usuario de otra organización no ve nada de la tuya.
- [ ] Sin sesión, cualquier ruta redirige a `/login`.

## 6. Qué reportar
Para cada fallo: ruta, pasos, resultado esperado vs. obtenido y el texto del error. Si el error es de base de datos,
copia el mensaje de la consola del navegador o del terminal de `npm run dev`.
