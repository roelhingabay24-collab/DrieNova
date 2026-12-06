# ADR 0001: npm workspaces instead of pnpm

**Status:** accepted (2026-12-06)

- **Context:** The architecture document specified `pnpm-workspace.yaml`. pnpm is not installed in this environment. npm 11 supports workspaces natively, and the free CI runner already has it.
- **Decision:** use npm workspaces (`apps/web`, `packages/shared`) with a committed `package-lock.json`.
- **Consequences:** one tool fewer. Switching to pnpm later is mechanical: add the workspace file, then `pnpm import`.
