# GEA | Paquete de diseño web

Propuesta de diseño e implementación visual para el Centro Cultural Lucy Tejada. Versión 1.0 · 29 de noviembre de 2026.

**No es el frontend conectado al backend.** Es un prototipo React de alta fidelidad con datos ficticios, navegación, componentes, formularios, ejemplos de estados y capturas generadas desde el propio código. Codex debe sustituir los modelos de demostración por la API y completar los flujos dependientes del estado real; no debe rediseñar las interfaces. No utilizar este prototipo como sistema de producción ni introducir datos reales.

## Cómo usar

1. Abrir `vista-previa.html` en un navegador para explorar el prototipo sin instalación, con el selector de roles de demostración. Esta vista usa React 18.2.0 embebido localmente y no hace solicitudes de red.
2. Para trabajar en el código con el stack del repositorio: `npm install` y `npm run dev`, con Node.js 24 LTS. Navegar a `/login`. `npm run build` genera el frontend de Vite cuando las dependencias estén instaladas.
3. Consultar `galeria.html` para ver las capturas de cada pantalla y formulario; abrir las imágenes individuales en `capturas/` para inspeccionar a resolución original.
4. Leer `docs/DESIGN_SYSTEM.md` y `docs/INTEGRATION.md`; entregar `AGENTS.md` a Codex con el paquete y el repositorio actual. No sustituir el backend ni sus documentos oficiales.

## Archivos

- `src/App.js`: componentes React reutilizables y pantallas; utiliza `React.createElement` (JavaScript sin transpilar JSX) y hooks; se puede conservar o formatear como JSX sin alterar el render.
- `src/styles.css`: tokens, tipografía, layouts, estados, componentes, media queries.
- `src/data.js`: catálogos, menús, datos exclusivamente ficticios y esquemas de formularios.
- `src/icons.js`: iconografía lineal SVG original.
- `src/main.js`: entrada React 18 y BrowserRouter de React Router.
- `src/api-contract.js`: utilidades y rutas confirmadas/propuestas, para integrar con `apiFetch` ya presente en GEA; no activa por sí solo el modo real.
- `docs/render-check.json`: resultado de la comprobación de representación en Chromium.

## Base y alcance

Se conserva React 18, React Router, Vite, CSS y Recharts como dependencia existente; las gráficas de esta referencia se construyen con CSS y etiquetas accesibles, por lo que no requieren otro paquete. Se mantiene la gestión exclusivamente académica y los seis roles. Los documentos oficiales del repositorio y las decisiones de negocio aprobadas prevalecen sobre cualquier ejemplo visual.

Revisión del repositorio de referencia: rama `desarrollo/backend-final`, commit `71d6850` (contrato previo a la iteración de cierre). No se presumió que los endpoints del prompt correctivo ya estuvieran implementados. La nomenclatura exacta de las nuevas rutas y esquemas debe cotejarse con la rama resultante.

**Verificación:** se comprobó sintaxis JavaScript mediante `node --check` y render de pantallas en Chromium usando React 18.2.0 localmente. El entorno no tiene acceso al registro npm; por ello no se ejecutó la instalación Vite ni `npm run build` con las versiones del proyecto. Tampoco se probaron sesiones, mutaciones, reportería, seguridad o datos reales contra el backend. Los ejemplos de políticas, métricas y personas son ficticios. La identidad gráfica es una propuesta de GEA, no un escudo o marca oficial de la Alcaldía.
