
import { supabase } from "../config/supabase.js";

export async function requestAdmin(options = {}, functionName = "admin-orders") {
  const { data, error } = await supabase.functions.invoke(
    functionName,
    options
  );

  if (error) {
    // Non-2xx responses carry the useful message in the response body.
    const body = await error.context?.json?.().catch(() => null);
    throw new Error(body?.error || error.message || "Admin request failed.");
  }

  if (data?.error) {
    throw new Error(data.error);
  }

  return data;
}

export async function getOrders() {
  const data = await requestAdmin({
    method: "GET",
  });

  return data.orders || [];
}

export async function reviewOrder(orderId, decision, note = "") {
  const allowedDecisions = [
    "verified",
    "rejected",
    "resubmission_requested",
  ];

  if (!orderId) {
    throw new Error("Order ID is required.");
  }

  if (!allowedDecisions.includes(decision)) {
    throw new Error("Invalid review decision.");
  }

  return requestAdmin({
    method: "POST",
    body: {
      order_id: orderId,
      action: decision,
      note: note.trim(),
    },
  });
}
