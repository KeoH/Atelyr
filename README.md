# Atelyr

Aplicación de escritorio *local-first* de **KeoH Game Suite** para centralizar documentación de diseño (**GDD**), tablero **Kanban**, **Enfoque de hoy** y seguimiento de **Assets y Placeholders** en videojuegos indie.

Todos los documentos y tareas viven como archivos Markdown (`.md`) con *frontmatter* YAML dentro de `<tu-juego>/.atelyr/`, 100% legibles en Git y sin bases de datos ocultas.

## Stack y arquitectura

- **Frontend:** Angular 22+ (Standalone, Zoneless, Signals) + Tailwind CSS v4 + `@angular/cdk/drag-drop` + `marked` + `DOMPurify` (fallback de Sanitizer API nativa)
- **Backend:** Tauri v2 (Rust) + `tauri-plugin-dialog` + `tauri-plugin-opener` + `notify` (watcher con supresión de auto-eventos) + `serde_yaml` (recuperación segura ante YAML inválido)
- **Gestor JS/TS:** `pnpm` (`pnpm@12.9.1`)
- **Aspecto visual:** Shell obsidian/slate de KeoH Game Suite (`#0d1017` → `#131722` → `#1a2030`) con ventana sin bordes y acentos propios de Atelyr (ámbar `#f59e0b`, terracota `#e07a5f`, esmeralda `#10b981`).

## Estructura `.atelyr/`

```text
mi-juego/
└── .atelyr/
    ├── config.json          # Columnas Kanban, hitos y contador next_task_id
    ├── assets-meta.json     # Estado Placeholder / Final de cada asset
    ├── .gitignore           # Ignora .cache/
    ├── .cache/
    ├── docs/                # Documentación GDD (.md) en subcarpetas
    ├── tasks/               # Tareas Kanban (AT-XX-slug.md) con <!-- atelyr:comments -->
    └── captures/
```

## Atajos de teclado

- `Ctrl+K` / `Cmd+K`: Paleta de comandos (docs, tareas, assets y acciones)
- `Ctrl+Shift+N` / `Cmd+Shift+N`: Captura rápida de tarea
- `Ctrl+Enter`: Enviar comentario en el detalle de tarea
- `Esc`: Cerrar modal activo o panel lateral de tarea

## Comandos principales

```bash
make install      # Instala dependencias con pnpm
make web          # Arranca solo el frontend Angular en http://localhost:1440 (modo demo)
make dev          # Arranca Atelyr de escritorio con Tauri
make build        # Compila el frontend Angular para producción
make check        # Verifica el backend Rust (cargo check)
make test         # Ejecuta Vitest (frontend) y cargo test (backend)
make bundle       # Genera instaladores Linux (.deb, .rpm, .AppImage)
```

## CI/CD y Releases

Atelyr sigue exactamente el mismo flujo de integración y entrega continua que `launcher/` y `spritarium/`:

- `.github/workflows/ci.yml`: Build + tests con cobertura en Vitest y `cargo llvm-cov`, con resumen automático en PRs (`coverage-summary.mjs`).
- `.github/workflows/release.yml`: Ejecuta CI, gestiona PRs/tags con `release-please`, compila `.deb`, `.rpm` y `.AppImage` en `ubuntu-22.04` y publica artefactos junto con `SHA256SUMS.txt`.
