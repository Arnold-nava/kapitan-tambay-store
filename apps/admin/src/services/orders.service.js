
import { supabase } from "../config/supabase.js";

const FUNCTION_NAME = "admin-orders";

async function requestAdmin(options = {}) {
  const { data, error } = await supabase.functions.invoke(
    FUNCTION_NAME,
    options
  );

  if (error) {
    throw new Error(error.message || "Admin request failed.");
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
