# Web Frontend Agent Guidelines (`web/`)

Before using `ui-sdk`, follow the `ui-sdk` skill if it's installed (`.agents/skills/ui-sdk/SKILL.md`), and read `node_modules/@ui-sdk/react/docs/llms.txt`. To build a new component, also search `node_modules/@ui-sdk/react/docs/core.md` by heading, and read `node_modules/@ui-sdk/react/docs/rendering.md` next to it.

## Project Conventions
- Framework: TanStack Start (React 19+) + Tailwind CSS v4 + `@ui-sdk/react` / `@ui-sdk/core` + `shadcn` (`-b ui-sdk`).
- Keep `@import "@ui-sdk/core/layer.css";`, `@import "tailwindcss";`, and `@import "@ui-sdk/core/web.css" layer(components);` at the top of `src/styles.css` in that exact order.
- Import every `ui-sdk` component from its own entry point (e.g., `@ui-sdk/react/tabs`, `@ui-sdk/react/dialog`, `@ui-sdk/react/select`, `@ui-sdk/react/drawer`, `@ui-sdk/react/button`, `@ui-sdk/react/field`). Never import from `@ui-sdk/react` root.
- Keep zero horizontal overflow across mobile (`320px`, `390px`), tablet (`768px`), and desktop (`1024px`, `1440px`) viewports.
- Never hardcode personal paths, private hostnames, or secrets anywhere in `web/`.
