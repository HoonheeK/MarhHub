# MarhHub Development Guidelines

1. **100% English UI Strings**: Every label, button, badge, modal, tooltip, and placeholder in `src/ui` MUST be written in English (aligned with `MarhNote/PROJECT_GUIDELINES.md`).
2. **Tauri -> Web Adapter Boundary**:
   - `src/core/*`, `src/connectors/*`, and `src/ui/*` MUST NOT directly import `@tauri-apps/*`.
   - All OS/Storage/Vault/Deep-link operations go through `IPlatformAdapter` (`src/adapters/types.ts`), automatically switching between `TauriPlatformAdapter` (Windows Desktop) and `WebPlatformAdapter` (Browser/Server).
3. **Architecture Blueprint**:
   - Always refer to `C:\START\09_ProgDrill\Tauri\MarhNote\COLLAB_HUB_ARCHITECTURE.md` for canonical schemas, `UUID v7` + `deleted_at` + `sync_outbox` rules, and `MarhNote` / `MHZipy` integration protocols.
