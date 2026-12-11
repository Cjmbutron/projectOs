/**
 * Plantilla de importación de actividades. Separador «;» y BOM para que Excel (configuración regional en español)
 * la abra en columnas y con acentos. Las predecesoras van separadas por «|»: «2|3SS+2» = FS con la 2 y SS con la 3 y 2 días de desfase.
 */
export const ACTIVITIES_TEMPLATE_NAME = 'plantilla-actividades.csv';

export const ACTIVITIES_TEMPLATE = '﻿' + [
  'id;nombre;duracion;predecesoras',
  '1;Levantamiento de requisitos;5;',
  '2;Diseño de la solución;8;1',
  '3;Configuración del sistema;10;2',
  '4;Pruebas con el usuario;4;3|2SS+2',
  '5;Hito: entrega del diseño;0;2',
].join('\r\n') + '\r\n';

/**
 * Plantilla de importación con estructura WBS (esquema numerado). Misma convención: «;» y BOM.
 * El código «edt» arma la jerarquía; las filas con hijas son grupos y las demás actividades.
 * «tipo» solo hace falta para un grupo sin actividades (grupo) o para forzar un hito.
 */
export const OUTLINE_TEMPLATE_NAME = 'plantilla-actividades-con-wbs.csv';

export const OUTLINE_TEMPLATE = '﻿' + [
  'edt;nombre;duracion;predecesoras;tipo',
  '1;Fase 2: SBO, Gestor Documental y RPAs;;;',
  '1.1;Etapa 1: Preparación inicial;;;',
  '1.1.1;Sesión de coordinación de inicio del proyecto;1;;',
  '1.1.2;Resolución matriz de pendientes;3;1.1.1;',
  '1.2;Fin Etapa 1;0;1.1.2;hito',
  '1.3;Etapa 2: Exploración;;;',
  '1.3.1;Frente SBO;;;',
  '1.3.1.1;Revisión interna LBC;3;1.2;',
  '1.3.1.2;Revisión y validación del diseño integral;5;1.3.1.1SS+2;',
  '1.3.2;Frente Desarrollo e Integraciones;;;grupo',
  '1.4;Fin Etapa 2;0;1.3.1.2;hito',
].join('\r\n') + '\r\n';
