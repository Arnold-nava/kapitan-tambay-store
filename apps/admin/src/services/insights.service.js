import { requestAdmin } from "./orders.service.js";

const FUNCTION_NAME = "admin-insights";

export function getInsights() {
  return requestAdmin({ method: "GET" }, FUNCTION_NAME);
}

export function retryDelivery(deliveryId) {
  return requestAdmin(
    { method: "POST", body: { delivery_id: deliveryId } },
    FUNCTION_NAME
  );
}
