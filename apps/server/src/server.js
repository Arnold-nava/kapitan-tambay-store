
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../.."
);

dotenv.config({
  path: path.join(projectRoot, ".env"),
});

// Load application modules only after environment variables are available.
const [
  { default: app },
  { startDeliveryWorker },
  { sendAlert },
  { getConfig },
] = await Promise.all([
  import("./app.js"),
  import("./services/delivery-worker.js"),
  import("./services/alerts.js"),
  import("./config.js"),
]);

const port = Number(process.env.PORT || 3000);

const stopDeliveryWorker = startDeliveryWorker();

const server = app.listen(port, () => {
  console.log(`KAPITAN TAMBAY API listening on port ${port}`);
});

let shuttingDown = false;

async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;

  // Do not let a stuck connection block the host from restarting us.
  setTimeout(() => process.exit(1), 45_000).unref();

  server.close();
  await stopDeliveryWorker();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

process.on("unhandledRejection", (error) => {
  console.error("Unhandled rejection:", error);
  void sendAlert(
    getConfig().alertWebhookUrl,
    `Server error: ${error?.message || error}`
  );
});
