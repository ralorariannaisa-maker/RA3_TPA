# Bodeguita

Versión beta (RA3 – Taller de Programación de Aplicaciones; evolución del prototipo RA2) de una app web para una bodega: inventario, compras y ventas.
Hecho con Node.js, Vite y React (JavaScript). Cliente React + API REST en Node.js con base de datos SQLite (`bodeguita.db`) y un asistente de IA (OpenAI opcional). Requiere Node.js 22.5 o superior. Documentación completa en `DOCUMENTACION_RA3.md`. La moneda es el sol (S/).

## Comandos

```bash
npm install
npm run server   # API REST en http://localhost:3001 (otra terminal)
npm run dev      # abre http://localhost:5173
npm test         # pruebas de la API
npm run build    # genera la carpeta dist
```

## Usuario de prueba

- Usuario: `admin`
- Contraseña: `Admin123`

También puedes crear tu propio usuario en la pantalla de registro.

## Paleta y tipografía

| Uso | Color |
|---|---|
| Verde principal | `#1F6F4A` |
| Verde oscuro | `#14513A` |
| Verde claro | `#E3F1E9` |
| Ámbar (acento) | `#F2A900` |
| Ámbar claro | `#FFF3D1` |
| Rojo (errores) | `#B3261E` |
| Fondo | `#F6F5F0` |

Tipografía: **Inter** (con `system-ui` como respaldo).
