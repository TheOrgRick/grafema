# Herramientas para novelistas

- **Escribir**: raya de diálogo, comillas y puntos suspensivos al teclear, revisor de diálogos, recortes, lectura en voz alta y capítulos que se ordenan arrastrando (botón de pluma del manuscrito).
- **Biblia viva**: los nombres de tus fichas se reconocen en el texto, con su tarjeta y sus apariciones por capítulo. Entrevista al personaje, cambios a lo largo de la historia y biblia compartida entre los libros de una saga.
- **Planear**: Escenas (tarjetas por capítulo), Misterio (pistas que se siembran y se revelan, con avisos), Tiempo y familia (línea de tiempo y árbol) y Metas (por día, por libro y racha).
- **Revisar**: buscar y reemplazar en todo el libro (`Ctrl+Mayús+B`), repeticiones y muletillas.
- **Compartir**: EPUB con portada y notas enlazadas, y copias para lectores beta que devuelven sus comentarios.
- Código: los datos nuevos de cada proyecto están en `extra/<parte>.json` y viajan dentro del `.grafema`.

---

# Diseño nuevo

- **Mismo estilo, más limpio**: negro, grises y amarillo, logo y rótulos de píxeles, cubos de alambre. La sección abierta se marca en gris con el icono amarillo; el amarillo queda para la acción principal y lo elegido.
- **Inicio**: el proyecto reciente arriba y todos los proyectos en una lista con género, capítulos, palabras y última edición.
- **Icono y color de cada historia**: 24 iconos y 8 colores (Cambiar icono). Sin elegir, el icono depende del género. Viajan dentro del `.grafema`.
- **Configuración** (antes Ajustes): botón al pie del menú y secciones Apariencia (tema claro, oscuro o del sistema), Escritura, Corrector, Respaldo, Autor, Datos y privacidad y Acerca de.
- **Biblia**: una sola lista agrupada por tipo; elegir un tipo deja abierto solo ese.
- **Mapa de ideas**: tarjetas sobrias y, al elegir un nodo, sus conexiones en amarillo.

---

# Páginas, notas al pie y Word

- **Hojas reales en el editor**: el texto se reparte en hojas separadas con sus márgenes, igual que en el PDF. Evita líneas sueltas y no deja un título solo al final de la hoja. El título del capítulo se escribe en la propia hoja y la barra de estado dice «Página X de Y».
- **Notas al pie en su hoja**: se escriben directamente al pie de la página donde está la llamada, con negrita, cursiva, subrayado y tachado. `Esc` o el número de la nota vuelven al texto. En el PDF también van al pie, y una nota muy larga continúa en la hoja siguiente.
- **Encabezado y pie de página**: tres zonas cada uno, con campos de página, total, título, autor y capítulo (Manuscrito › Página, o doble clic sobre ellos). Salen en pantalla, en el PDF y en el .docx.
- **Párrafo** (menú de interlineado): sangría izquierda y derecha, primera línea o francesa, espacio antes y después. El proyecto puede fijar el espacio entre párrafos y la sangría generales.
- **Pegar desde Word, Google Docs o LibreOffice** conserva títulos, énfasis, listas, alineación y notas al pie, y adopta la letra del manuscrito. `Ctrl+Mayús+V` pega solo el texto.
- **Control de cambios**: Enter y unir párrafos también quedan marcados (¶), y Word los reconoce.
- **.docx**: importa y exporta sangrías, espaciado, notas con formato, encabezado, pie y tabla de contenido. Las notas finales de Word se importan como notas al pie.
- **Exportar**: la vista previa muestra las páginas reales del PDF y el índice lleva números de página.
- **Texto continuo**: se activa en el menú de modos, desmarcando «Ver hojas separadas». Los modos enfoque y lectura siempre lo usan.
- Código: `src/shared/paginator.js` (cálculo, común al editor, la vista previa y el PDF) y `src/renderer/js/editor-pages.js`. Pruebas en `tests/paginas.test.js` y `tests/e2e/paginas.e2e.js`.
- Límites: el control de cambios no registra cambios de formato; el manuscrito no admite imágenes ni tablas; en pantalla, una nota de más de media hoja se desplaza dentro de su hueco.

---

# Sin publicar — red de seguridad del texto

- **Historial** (sección nueva): versiones automáticas de cada capítulo mientras escribes (como mucho una cada 10 minutos, y siempre que se borre de golpe más del 20 % del texto) y versiones guardadas a mano. Compara con el texto actual y recupera; lo que había también se guarda. Limpieza: todo en 24 horas, una por día durante un mes y luego una por semana. Las guardadas a mano no se borran.
- **Papelera** de capítulos (en Historial) y de proyectos (al pie de Inicio): 30 días para recuperarlos.
- **Respaldo automático** (Configuración): copia `.grafema` de cada proyecto que cambió en la carpeta que elijas, al abrir y cada 30 minutos. Conserva los últimos 7 días con cambios.
- El historial y la papelera se quedan en el equipo: no viajan dentro del `.grafema`.

---

# Grafema 1.2 — archivo de proyecto `.grafema`

- Nuevo formato **`.grafema`**: un ZIP con `manifest.json`, `project.json`, `bible.json`, `maps/*.json` y `chapters/*.docx`. Contiene el proyecto completo y no guarda rutas del sistema (portable entre equipos).
- **Guardar copia** (en Inicio y en Exportar) confirma qué lleva el archivo, dónde quedó y si falta algo. **Abrir archivo .grafema** (botón, doble clic o arrastrar a la ventana): si el proyecto ya está en el equipo compara las dos versiones y pregunta, en vez de duplicarlo. Nunca pisa un proyecto existente.
- **Asociación de archivos** en Windows: doble clic en un `.grafema` lo importa y lo abre (con Grafema ya abierto o cerrado).
- Protecciones: lista blanca de nombres dentro del archivo (sin rutas fuera del proyecto), límites contra «zip bombs», importación atómica (si falla, no queda nada a medias) y avisos si falta algún capítulo.
- `zip.js`: `readZip` acepta límites (`maxEntry`, `maxTotal`, `maxCount`).
- Pruebas nuevas en `tests/proyecto-archivo.test.js` (10).

---

# Grafema 1.1 — lista de cambios

**Grafema by Petricorp** · pasa de 1.0.0 a 1.1.0 · sigue siendo Electron + JavaScript.

## Qué es nuevo

### Del documento de proyecto (secciones 3.1 y 3.2)
| Cambio | Detalle |
|---|---|
| **PDF ampliado** | Además del manuscrito, el PDF puede incluir la **biblia del proyecto** (por tipo de perfil, con imágenes y relaciones), los **mapas mentales** y un **índice**. Cada sección es opcional y se puede exportar solo biblia o solo mapas. |
| **Mapas en el PDF** | Cada mapa se dibuja en vectorial en su **propia página horizontal**. El PDF final une las páginas verticales y las horizontales y numera de corrido. |
| **Varios mapas mentales** | Un proyecto puede tener hasta 60 mapas. Pestañas arriba del mapa para cambiar; crear, renombrar, duplicar y eliminar. Se recuerda el último mapa abierto. |
| **Migración automática** | El mapa único de la versión 1.0 pasa a ser «Mapa 1». El archivo original se conserva como `map.json.migrado`. |

### Funciones tomadas de WordCraft (reimplementadas en JavaScript; no se usó código ni marca de WordCraft)
| Función | Atajo | Notas |
|---|---|---|
| **Esquema (navegación por encabezados)** | pestaña *Esquema* | Lista Título 1/2/3 con palabras por sección, filtro, salto a la sección y sección actual resaltada. |
| **Notas al pie** | `Ctrl+Alt+F` | Numeración automática. Son notas al pie **reales** en el .docx y van **al final de cada capítulo** en el PDF. |
| **Comentarios en el margen** | `Ctrl+Alt+M` | Tarjetas junto al texto, resolver/reabrir, eliminar. El estado «resuelto» se conserva en el .docx. |
| **Control de cambios** | `Ctrl+Mayús+T` | Marca lo escrito y lo borrado; aceptar/rechazar uno por uno o todos. Se guarda en el .docx y Word lo reconoce. |
| **Modo enfoque** | `Ctrl+Mayús+F` | Oculta el panel, atenúa los demás párrafos y mantiene la línea al centro. `Esc` para salir. |
| **Modo lectura** | `Ctrl+Mayús+L` | Solo lectura, columna cómoda, tamaño de letra ajustable, progreso y cambio de capítulo. |
| **Buscar y reemplazar avanzado** | `Ctrl+F` | Expresiones regulares (con `$1`, `$&`, `$<nombre>`) y «palabra completa». Respeta el control de cambios. |
| **Plantillas de inicio** | *Nuevo proyecto* | En blanco, Novela en tres actos, Novela de suspenso, Cuento, Guion (Courier 12). Traen capítulos y texto guía. |

### Animaciones (pedido nuevo)
* Transiciones suaves al cambiar de sección, en tarjetas, menús, avisos, paneles y nodos nuevos del mapa; solo `opacity`/`transform` para que sean baratas.
* **Interruptor en Ajustes › Apariencia › Animaciones** que las apaga por completo (solo siguen girando los indicadores de carga). Se recuerda entre sesiones y también se respeta la preferencia de Windows «Efectos de animación».

## Correcciones y mejoras de diseño hechas durante las pruebas
* Los diálogos altos (como el de nuevo proyecto con plantillas) **ya no se salen de la ventana**: el cuerpo se desplaza y los botones siempre se ven.
* Las tarjetas de comentarios se realinean al cambiar el zoom y no se solapan.
* El conteo de palabras ignora el texto marcado como eliminado y las marcas de nota.
* Insertar una nota al pie a media línea no parte el párrafo (se descubrió y corrigió con las pruebas).

## Verificación
* **67 pruebas del núcleo** (43 existentes + 24 nuevas) y **6 suites en Chromium real** (bienvenida, editor, biblia, mapa, tamaños y 13 comprobaciones nuevas): todas correctas, sin errores de consola.
* El .docx con notas, comentarios y cambios **pasa la validación de esquemas de Office** y abre bien en LibreOffice.
* Sin desbordes de diseño a 1024×640 con el panel de revisión abierto.

## Límites conocidos (conviene saberlos)
* **El instalador .exe no se generó aquí**: requiere Windows y descargar Electron. Se compila en tu equipo con `CONSTRUIR_EXE.bat` (ver LEEME.txt).
* Las pruebas corrieron en Chromium, no dentro de Electron/Windows: lo propio de Electron (impresión a PDF real, efecto Mica) y los **acentos con teclas muertas mientras el control de cambios está activo** conviene probarlos en tu PC con teclado en español.
* Control de cambios: no registra cambios de formato ni saltos de párrafo; con él activo, `Retroceso` no une párrafos y no se pueden arrastrar textos. Un `Ctrl+Z` puede necesitar dos pulsaciones tras escribir.
* PDF: las notas van al final del capítulo (no al pie de página); el índice no lleva números de página; los comentarios no se imprimen.
* Buscar con expresiones regulares: una expresión patológica puede tardar en terminar.

## Sin cambiar todavía (necesita tu decisión)
* **Logo nuevo** (sección 3.4): falta saber si se conserva el nombre y qué estilo buscas.
* Modo oscuro de la paleta propuesta e imagen de referencia de estilo.
