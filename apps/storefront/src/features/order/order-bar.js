import { loadOpenOrders, orderUrl } from "./order-api.js";
import { getOpenOrders } from "./recent-orders.js";

const CHECK_INTERVAL_MS = 15_000;

// Most important first.
const MESSAGES = {
  receipt_needed: ["We need a new receipt for", "Send new receipt"],
  approved: ["Ready to download:", "Get your files"],
  rejected: ["Payment not approved for", "See why"],
  pending_review: ["Checking your payment for", "View order"],
};

async function update() {
  if (document.hidden) return;

  const orders = getOpenOrders().length ? await loadOpenOrders() : [];
  const status = Object.keys(MESSAGES).find((key) =>
    orders.some((order) => order.status === key)
  );
  let bar = document.querySelector(".order-bar");

  if (!status) {
    bar?.remove();
    return;
  }

  const order = orders.find((item) => item.status === status);
  if (bar?.dataset.state === `${order.order_reference} ${status}`) return;

  if (!bar) {
    bar = document.createElement("div");
    bar.className = "order-bar";
    bar.setAttribute("role", "status");
    document.body.append(bar);
  }

  const [text, action] = MESSAGES[status];
  const message = document.createElement("span");
  message.textContent = `${text} ${order.product_name}`;

  const link = document.createElement("a");
  link.href = orderUrl(order.order_reference, order.order_key);
  link.textContent = action;

  bar.dataset.state = `${order.order_reference} ${status}`;
  bar.dataset.status = status;
  bar.replaceChildren(message, link);
}

/** Keeps an unfinished order in view while the customer browses the store. */
export function showOrderBar() {
  update();
  setInterval(update, CHECK_INTERVAL_MS);
  document.addEventListener("visibilitychange", update);
}
