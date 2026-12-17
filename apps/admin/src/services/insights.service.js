import { supabase } from "../config/supabase.js";

async function request(options) {
  const { data, error } = await supabase.functions.invoke(
    "admin-insights",
    options
  );

  if (error) {
    // Non-2xx responses carry the useful message in the response body.
    const body = await error.context?.json?.().catch(() => null);
    throw new Error(body?.error || error.message || "Admin request failed.");
  }

  return data;
}

export function getInsights() {
  return request({ method: "GET" });
}

export function retryDelivery(deliveryId) {
  return request({ method: "POST", body: { delivery_id: deliveryId } });
}
