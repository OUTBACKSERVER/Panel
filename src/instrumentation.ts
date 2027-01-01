export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { initPlugins } = await import("@/lib/plugins");
    const { loaded, errors } = await initPlugins();
    if (loaded.length || errors.length) {
      console.log(`[plugins] loaded: ${loaded.join(", ") || "none"}`);
      for (const e of errors) console.error(`[plugins] ${e.id}: ${e.error}`);
    }
    const { startOrderWorker, startExternalNodeWorker } = await import("@/lib/provisioning");
    startOrderWorker();
    startExternalNodeWorker();
    const { startEmailWorker } = await import("@/lib/email-jobs");
    startEmailWorker();
  }
}
