import { isTauriRuntime } from "../adapters";

export interface UpdateAlertPayload {
  title: string;
  message: string;
}

export interface UpdateConfirmPayload {
  title: string;
  message: string;
  version: string;
  onConfirm: (onProgress?: (status: string) => void) => Promise<void>;
}

export async function checkForUpdates(
  manual: boolean,
  onAlert: (title: string, message: string) => void,
  onConfirm: (payload: UpdateConfirmPayload) => void
): Promise<void> {
  if (!isTauriRuntime()) {
    if (manual) {
      onAlert(
        "Desktop Only",
        "Automatic updates are only available in the MarhHub desktop app."
      );
    }
    return;
  }

  try {
    const [{ check }, { relaunch }] = await Promise.all([
      import("@tauri-apps/plugin-updater"),
      import("@tauri-apps/plugin-process"),
    ]);

    const update = await check();
    if (update) {
      onConfirm({
        title: "Update Available",
        version: update.version,
        message: `Update to v${update.version} is available!\n\nRelease notes:\n${
          update.body || "No release notes provided."
        }`,
        onConfirm: async (onProgress) => {
          let downloaded = 0;
          let contentLength = 0;
          try {
            onProgress?.("Downloading update...");
            await update.downloadAndInstall((event) => {
              if (event.event === "Started") {
                contentLength = event.data.contentLength ?? 0;
                downloaded = 0;
                onProgress?.("Downloading update...");
              } else if (event.event === "Progress") {
                downloaded += event.data.chunkLength;
                if (contentLength > 0) {
                  const pct = Math.min(
                    100,
                    Math.round((downloaded / contentLength) * 100)
                  );
                  onProgress?.(`Downloading update... ${pct}%`);
                }
              } else if (event.event === "Finished") {
                onProgress?.("Installing update and restarting...");
              }
            });
            await relaunch();
          } catch (installErr) {
            console.error("Failed to install update:", installErr);
            onAlert(
              "Update Failed",
              `Failed to download or install update:\n${installErr}`
            );
          }
        },
      });
    } else if (manual) {
      onAlert("No Updates", "You are on the latest version.");
    }
  } catch (error) {
    console.error("Failed to check for updates:", error);
    if (manual) {
      onAlert("Update Error", `Failed to check for updates:\n${error}`);
    }
  }
}
