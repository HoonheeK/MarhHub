import type { IPlatformAdapter } from "./types";
import { TauriPlatformAdapter } from "./tauri/tauriAdapter";
import { WebPlatformAdapter } from "./web/webAdapter";

let singletonAdapter: IPlatformAdapter | null = null;

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function getPlatformAdapter(): IPlatformAdapter {
  if (!singletonAdapter) {
    singletonAdapter = isTauriRuntime()
      ? new TauriPlatformAdapter()
      : new WebPlatformAdapter();
  }
  return singletonAdapter;
}
