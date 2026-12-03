<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- Digital-twin code lives in `src/twin/`: `sim/` is pure TypeScript (building model, energy simulation, forecast) with no React/three imports; `scene/` draws sim state with React Three Fiber; `ui/` holds the HTML overlay panels. Why: rules stay testable and the scene can change without touching data logic.
- Shared state uses the tiny store in `src/twin/store.ts` (`useTwin` selector / `setTwin`); per-frame animated values live in the mutable `fx` object read inside `useFrame`. Why: avoids 60 fps React re-renders.
- The `/` route is `ssr: false` because it mounts a WebGL canvas. Why: three.js must never render on the server.
- Sky and reflections are procedural (drei `Sky` inside `Environment`); never use `<Environment preset>`. Why: presets fetch HDRs from a third-party CDN and blank the scene when it fails.
- The canvas wrapper sets `data-scene-ready` after the first frames; use it for browser checks.

## Project rules

- Digital-twin code lives in `src/twin/`: `sim/` is pure TypeScript (building model, energy simulation, forecast) with no React/three imports; `scene/` draws sim state with React Three Fiber; `ui/` holds the HTML overlay panels. Why: rules stay testable and the scene can change without touching data logic.
- Shared state uses the tiny store in `src/twin/store.ts` (`useTwin` selector / `setTwin`); per-frame animated values live in the mutable `fx` object read inside `useFrame`. Why: avoids 60 fps React re-renders.
- The `/` route is `ssr: false` because it mounts a WebGL canvas. Why: three.js must never render on the server.
- Sky and reflections are procedural (drei `Sky` inside `Environment`); never use `<Environment preset>`. Why: presets fetch HDRs from a third-party CDN and blank the scene when it fails.
- The canvas wrapper sets `data-scene-ready` after the first frames; use it for browser checks.
