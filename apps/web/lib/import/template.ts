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
