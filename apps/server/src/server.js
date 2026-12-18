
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
  { startDiscordBot },
  { sendAlert },
  { getConfig },
] = await Promise.all([
  import("./app.js"),
  import("./services/delivery-worker.js"),
  import("./services/discord-bot.js"),
  import("./services/alerts.js"),
  import("./config.js"),
]);

const port = Number(process.env.PORT || 3900);

const stopDeliveryWorker = startDeliveryWorker(startDiscordBot);

const server = app.listen(port, () => {
  console.log(`KAPITAN TAMBAY API listening on port ${port}`);
});

server.on("error", (error) => {
  console.error(
    error.code === "EADDRINUSE"
      ? `Port ${port} is already in use, so the delivery server did not start. Stop the other copy, or change PORT in .env.`
      : `The delivery server did not start: ${error.message}`
  );
  process.exitCode = 1;
  void shutdown();
});

let shuttingDown = false;

async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;

  // Do not let a stuck connection block the host from restarting us.
  setTimeout(() => process.exit(1), 45_000).unref();

  server.close();
  await stopDeliveryWorker();
  process.exit();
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
