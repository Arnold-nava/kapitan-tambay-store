import { json } from "../_shared/http.ts";
// The same code as the delivery server, so both send identical messages.
import {
  createDeliveryContext,
  processBatch,
} from "../../../apps/server/src/services/delivery-worker.js";

// Supabase stops a function after 150 seconds.
const STOP_AFTER_MS = 90_000;

// Called by the database timer. It needs no password: it accepts no input,
// returns no data, and each message can be claimed only once.
Deno.serve((req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const { context, missing } = createDeliveryContext();

  if (!context) {
    console.error("Delivery is not configured. Missing:", missing.join(", "));
    return json({ error: "Delivery is not configured." }, 500);
  }

  const stopAt = Date.now() + STOP_AFTER_MS;

  // The timer does not wait for emails to be sent.
  // @ts-ignore EdgeRuntime is provided by Supabase.
  EdgeRuntime.waitUntil(
    processBatch(context, () => Date.now() > stopAt)
      .catch((error: Error) => console.error("Delivery error:", error.message))
      .finally(() => context.mailer.close())
  );

  return json({ started: true }, 202);
});
