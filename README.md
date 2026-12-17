# Chequeo diario de carretillas

App web para que cada carretillero haga el chequeo de seguridad de su carretilla antes de usarla.

- **Frontend:** esta página (GitHub Pages), instalable en el móvil.
- **Backend:** Google Apps Script vinculado a la hoja `Registro_chequeos_carretillas`.
- El informe llega por correo y el histórico queda en la hoja (pestaña `Registros`).

## Archivos

| Archivo | Para qué sirve |
|---|---|
| `index.html` | Estructura de la pantalla |
| `css/estilos.css` | Aspecto (botones grandes para usar con guantes) |
| `js/config.js` | **URL de Apps Script**: el único archivo que hay que cambiar |
| `js/app.js` | Lógica: carga de datos, checklist, firma y envío |
| `manifest.json` | Datos para instalar la app en el móvil |
| `service-worker.js` | Permite abrir la app sin cobertura |
| `icons/` | Iconos de la app |

## Configuración

Edite `js/config.js` y ponga la URL de su aplicación web de Apps Script (termina en `/exec`).

Si cambia cualquier archivo, suba en `service-worker.js` la versión (`chequeo-v1` → `chequeo-v2`).
