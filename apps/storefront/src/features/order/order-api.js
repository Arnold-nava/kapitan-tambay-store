import { getOpenOrders } from "./recent-orders.js";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

export async function callOrderStatus(formData, accessToken = "") {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    throw new Error("Store configuration is missing.");
  }

  let response;

  try {
    response = await fetch(`${SUPABASE_URL}/functions/v1/order-status`, {
      method: "POST",
      headers: {
        apikey: SUPABASE_KEY,
        ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
      },
      body: formData,
    });
  } catch {
    throw new Error("We can't reach the store. Check your connection and try again.");
  }

  const result = await response.json().catch(() => ({}));

  if (!response.ok || !(result.order || result.orders)) {
    throw new Error(result.error || "We could not load your order. Please try again.");
  }

  return result;
}

/** Same link as in the emails: opens one order without signing in. */
export function orderUrl(reference, key) {
  return `/order#ref=${encodeURIComponent(reference)}&key=${encodeURIComponent(key)}`;
}

/** Latest status of the unfinished orders this device knows about. */
export async function loadOpenOrders() {
  const orders = await Promise.all(
    getOpenOrders().map(async ({ reference, key }) => {
      const form = new FormData();
      form.set("order_reference", reference);
      form.set("order_key", key);

      try {
        return (await callOrderStatus(form)).order;
      } catch (error) {
        console.error("Could not check an open order:", error);
        return null;
      }
    })
  );

  return orders.filter(Boolean);
}
