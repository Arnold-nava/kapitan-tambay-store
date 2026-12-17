
import "dotenv/config";
import app from "./app.js";
import { startDeliveryWorker } from "./services/delivery-worker.js";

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
