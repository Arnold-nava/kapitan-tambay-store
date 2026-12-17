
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
const [{ default: app }, { startDeliveryWorker }] = await Promise.all([
  import("./app.js"),
  import("./services/delivery-worker.js"),
]);

const port = Number(process.env.PORT || 3000);

const stopDeliveryWorker = startDeliveryWorker();

const server = app.listen(port, () => {
  console.log(`KAPITAN TAMBAY API listening on port ${port}`);
});

function shutdown() {
  stopDeliveryWorker();

  server.close(() => {
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
