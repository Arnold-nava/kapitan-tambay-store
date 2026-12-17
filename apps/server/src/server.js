
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import app from "./app.js";
import { startDeliveryWorker } from "./services/delivery-worker.js";

const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../.."
);

dotenv.config({
  path: path.join(projectRoot, ".env"),
});

const port = Number(process.env.PORT || 3000);

const stopDeliveryWorker = startDeliveryWorker();

const server = app.listen(port, () => {
  console.log(`KAPITAN TAMBAY API listening on http://localhost:${port}`);
});

function shutdown() {
  stopDeliveryWorker();

  server.close(() => {
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
