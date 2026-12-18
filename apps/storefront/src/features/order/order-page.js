import "../../styles/storefront.css";
import "../../styles/checkout.css";
import "../../styles/order.css";
import { createClient } from "@supabase/supabase-js";
import { toast } from "../../toast.js";
import { connectDiscord, joinServerAfterConnect } from "../discord/connect.js";
import { callOrderStatus } from "./order-api.js";
import {
  finishOrder,
  getCurrentOrder,
  getOpenOrders,
  getRecentOrders,
  rememberOrder,
  setCurrentOrder,
} from "./recent-orders.js";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

const supabase = SUPABASE_URL && SUPABASE_KEY
  ? createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: "pkce",
      },
    })
  : null;

const $ = (selector) => document.querySelector(selector);

// shortcut: asks every 15 seconds, switch to Supabase Realtime if that is too slow.
const LIVE_INTERVAL_MS = 15_000;

const ORDER_SKELETON = `
  <div class="kt-form-card kt-order-result" role="status" aria-label="Finding your order">
    <div class="skeleton skeleton-title"></div>
    <div class="skeleton skeleton-line"></div>
    <div class="skeleton skeleton-button"></div>
  </div>`;

let credentials = null;
let shownOrder = null;
let requestNumber = 0;

const STATUS = {
  pending_review: {
    title: "Payment under review",
    text: "We received your receipt and are checking it now. You don't need to do anything.",
    tone: "waiting",
  },
  receipt_needed: {
    title: "We need a new receipt",
    text: "We couldn't confirm the receipt you sent. Upload a new one below. You don't need to pay or order again.",
    tone: "action",
  },
  approved: {
    title: "Payment approved",
    text: "Your product is ready to download.",
    tone: "done",
  },
  rejected: {
    title: "Payment not approved",
    text: "We couldn't approve this payment. Contact support if you think this is a mistake.",
    tone: "action",
  },
  cancelled: {
    title: "Order cancelled",
    text: "This order was cancelled. Contact support if you have questions.",
    tone: "action",
  },
};

const DELIVERY = {
  email: {
    pending: "Email is queued",
    processing: "Email is being sent",
    sent: "Email sent. Check your spam folder if you can't find it.",
    failed: "Email could not be sent. Use the download button above.",
    skipped: "Email was not sent",
  },
  discord: {
    pending: "Discord role is queued",
    processing: "Discord role is being added",
    waiting_for_join: "Join our Discord server to get your product role",
    sent: "Discord role added",
    failed: "Discord role could not be added. Please contact support.",
    skipped: "No Discord role for this order",
  },
};

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;",
  })[character]);
}

function safeUrl(value) {
  return /^https:\/\//i.test(value || "") ? escapeHTML(value) : "";
}

function money(amount, currency) {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: currency || "PHP",
  }).format(Number(amount || 0));
}

function renderPage() {
  const recent = getRecentOrders();

  document.title = "Your orders | KAPITAN TAMBAY";
  document.body.innerHTML = `
    <div class="kt-checkout-page">
      <header class="kt-checkout-header">
        <a class="brand" href="/">
          <span class="brand-mark">KT</span>
          <span class="brand-name">KAPITAN <b>TAMBAY</b></span>
        </a>
        <a href="/" class="kt-back-link"><span>←</span> Back to store</a>
      </header>

      <main class="kt-checkout-main kt-order-main">
        <h1>Your orders</h1>
        <p class="kt-order-intro">
          Check your payment status, download your product, or send a new receipt.
        </p>

        <div id="order-result" aria-live="polite"></div>

        <section class="kt-form-card kt-order-history" id="order-history" aria-live="polite">
          <div class="skeleton skeleton-title"></div>
          <div class="skeleton skeleton-line"></div>
        </section>

        <section class="kt-form-card">
          <h2 class="kt-order-form-title">Find an order by reference</h2>
          <form id="order-form" class="kt-form-section">
            <label for="order-reference">Order reference</label>
            <input
              id="order-reference"
              type="text"
              name="order_reference"
              placeholder="KT-20261218-1A2B3C4D"
              value="${escapeHTML(recent[0]?.reference || "")}"
              autocomplete="off"
              maxlength="20"
              required
            >

            <label for="order-email">Email used at checkout</label>
            <input
              id="order-email"
              type="email"
              name="email"
              placeholder="you@example.com"
              autocomplete="email"
              maxlength="254"
              required
            >

            <p id="order-error" class="kt-checkout-status" role="alert"></p>
            <button class="kt-submit-button" type="submit">Find my order</button>
          </form>

          ${recent.length ? `
            <div class="kt-recent">
              <h2>Recent orders on this device</h2>
              <ul>
                ${recent.map((item) => `
                  <li>
                    <button type="button" data-reference="${escapeHTML(item.reference)}">
                      <strong>${escapeHTML(item.productName || "Order")}</strong>
                      <span>${escapeHTML(item.reference)}</span>
                    </button>
                  </li>`).join("")}
              </ul>
            </div>` : ""}
        </section>

        <p class="kt-order-help">
          Need help? Read the <a href="/#faq">FAQ</a> or
          <a href="https://discord.com/users/911546860320227328" target="_blank" rel="noopener noreferrer">message us on Discord</a>
          or <a href="https://www.facebook.com/navaarnld/" target="_blank" rel="noopener noreferrer">Facebook</a>
          with your order reference.
        </p>
      </main>
    </div>
  `;

  $("#order-form").addEventListener("submit", lookUpOrder);

  $(".kt-recent")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-reference]");
    if (!button) return;

    const { key } = getRecentOrders().find((item) => item.reference === button.dataset.reference);
    if (key) {
      openFromList(button, { order_reference: button.dataset.reference, key });
      return;
    }

    $("#order-reference").value = button.dataset.reference;
    $("#order-email").focus();
  });

  $("#order-history").addEventListener("click", (event) => {
    const order = event.target.closest("[data-order]");
    if (order) openFromList(order, { order_reference: order.dataset.order });
    if (event.target.closest("[data-connect]")) startDiscordSignIn(event.target);
  });
}

async function getDiscordSession() {
  const { data } = (await supabase?.auth.getSession()) || {};
  const user = data?.session?.user;

  return user?.identities?.some((item) => item.provider === "discord")
    ? data.session
    : null;
}

async function startDiscordSignIn(button) {
  button.disabled = true;

  const { error } = await connectDiscord(supabase, `${window.location.origin}/order`);

  if (error) {
    console.error("Discord OAuth failed:", error);
    toast("Could not connect Discord. Please try again.");
    button.disabled = false;
  }
}

async function showHistory() {
  const history = $("#order-history");

  if (!(await getDiscordSession())) {
    history.innerHTML = `
      <h2>Order history</h2>
      <p>Connect the Discord account you used at checkout to see all your orders and references. You'll also join our Discord server automatically.</p>
      <button class="kt-order-discord" type="button" data-connect>Connect &amp; join Discord</button>`;
    return;
  }

  try {
    const form = new FormData();
    form.set("list", "true");
    const { orders } = await askOrderStatus(form);

    history.innerHTML = `
      <h2>Order history</h2>
      ${orders.length ? `
        <ul>
          ${orders.map((order) => `
            <li>
              <button type="button" data-order="${escapeHTML(order.order_reference)}">
                <span>
                  <strong>${escapeHTML(order.product_name)}</strong>
                  <small>${escapeHTML(order.order_reference)} · ${new Date(order.created_at).toLocaleDateString("en-PH", { dateStyle: "medium" })}</small>
                </span>
                <span class="kt-order-state" data-tone="${STATUS[order.status]?.tone || "waiting"}">${escapeHTML(STATUS[order.status]?.title || order.status)}</span>
              </button>
            </li>`).join("")}
        </ul>` : `
        <p>No orders are linked to this Discord account. If you checked out without Discord, use your reference and email below.</p>`}`;
  } catch (error) {
    history.innerHTML = `
      <h2>Order history</h2>
      <p role="alert">${escapeHTML(error.message)}</p>`;
  }
}

/** Adds whatever proves this is the buyer: the order key or the email. */
function addCredentials(form) {
  form.set("order_reference", credentials.order_reference);
  form.set("order_key", credentials.key || "");
  form.set("email", credentials.email || "");
}

async function openOrder(nextCredentials) {
  credentials = nextCredentials;
  const form = new FormData();
  addCredentials(form);

  shownOrder = null;
  const request = ++requestNumber;
  const { order } = await askOrderStatus(form);
  if (request !== requestNumber) return;

  showOrder(order);
}

/** Every successful lookup returns the key, so the email is not needed again. */
function showOrder(order) {
  credentials = { order_reference: order.order_reference, key: order.order_key };
  setCurrentOrder(credentials);
  rememberOrder(order.order_reference, order.product_name, order.order_key);
  renderOrder(order);
}

async function openFromList(button, orderCredentials) {
  button.disabled = true;
  button.setAttribute("aria-busy", "true");

  try {
    await openOrder(orderCredentials);
    $("#order-result").scrollIntoView({ block: "start" });
  } catch (error) {
    toast(error.message);
  } finally {
    button.disabled = false;
    button.removeAttribute("aria-busy");
  }
}

/** Download links differ on every request, so they do not count as a change. */
function fingerprint(order) {
  return JSON.stringify({ ...order, download_url: Boolean(order.download_url) });
}

function canStillChange(order) {
  if (["rejected", "cancelled"].includes(order.status)) return false;

  return (
    order.status !== "approved" ||
    order.deliveries.some(({ state }) =>
      ["pending", "processing", "waiting_for_join"].includes(state)
    )
  );
}

async function updateLive() {
  if (document.hidden || !shownOrder || !canStillChange(shownOrder)) return;

  const form = new FormData();
  addCredentials(form);

  const request = ++requestNumber;

  try {
    const { order } = await askOrderStatus(form);

    // The customer looked up another order or sent a receipt meanwhile.
    if (request !== requestNumber) return;
    if (fingerprint(order) === fingerprint(shownOrder)) return;

    if (order.status !== shownOrder.status) {
      toast(
        STATUS[order.status]?.title || "Your order was updated.",
        STATUS[order.status]?.tone === "action" ? "error" : "success"
      );
    }

    renderOrder(order);
    showHistory();
  } catch (error) {
    // The next check tries again.
    console.error("Live order update failed:", error);
  }
}

/** Where the order is now: receipt, payment check, then delivery. */
function progress(order) {
  const current = { receipt_needed: 0, pending_review: 1, approved: 2 }[order.status];
  if (current === undefined) return "";

  const finished = order.status === "approved" && !canStillChange(order);

  return `
    <ol class="kt-progress" data-status="${order.status}">
      ${["Receipt", "Payment check", "Delivery"].map((label, index) => `
        <li ${index < current || finished ? "data-done" : ""} ${index === current && !finished ? 'aria-current="step"' : ""}>
          <span class="${index === current && order.status !== "receipt_needed" && !finished ? "kt-spinner" : "kt-progress-dot"}"></span>${label}
        </li>`).join("")}
    </ol>`;
}

function renderOrder(order) {
  shownOrder = order;
  if (!["pending_review", "receipt_needed"].includes(order.status)) {
    finishOrder(order.order_reference);
  }

  const status = STATUS[order.status] || {
    title: order.status,
    text: "",
    tone: "waiting",
  };
  const downloadUrl = safeUrl(order.download_url);
  const inviteUrl = safeUrl(order.discord_invite_url);

  $("#order-result").innerHTML = `
    <section class="kt-form-card kt-order-result">
      ${progress(order)}
      <p class="kt-order-state" data-tone="${status.tone}">${escapeHTML(status.title)}</p>
      <h2>${escapeHTML(order.product_name)}</h2>
      <p>${escapeHTML(status.text)}</p>
      ${canStillChange(order) ? `
        <p class="kt-field-help">This page updates by itself.${order.status === "pending_review" ? " You can also leave. We'll email you, and your order stays saved on this device." : ""}</p>` : ""}

      ${order.review_note ? `
        <p class="kt-order-note"><strong>Note from the store:</strong> ${escapeHTML(order.review_note)}</p>` : ""}

      ${downloadUrl ? `
        <a class="kt-submit-button" href="${downloadUrl}">Download your product</a>
        <p class="kt-field-help">This link works for 1 hour. Come back here any time for a new one.</p>` : ""}

      ${order.status === "approved" && !downloadUrl ? `
        <p class="kt-order-note">The download isn't available right now. Please contact support.</p>` : ""}

      ${order.status === "receipt_needed" ? `
        <form id="receipt-form" class="kt-form-section kt-receipt-form">
          <label for="new-receipt">New receipt (JPG, PNG, WEBP or PDF, up to 5 MB)</label>
          <input id="new-receipt" type="file" name="receipt" accept="image/jpeg,image/png,image/webp,application/pdf" required>
          <label for="new-reference">Payment reference number (optional)</label>
          <input id="new-reference" type="text" name="payment_reference" maxlength="100" autocomplete="off">
          <p id="receipt-error" class="kt-checkout-status" role="alert"></p>
          <button class="kt-submit-button" type="submit">Send new receipt</button>
        </form>` : ""}

      <dl class="kt-order-facts">
        <div><dt>Reference</dt><dd>${escapeHTML(order.order_reference)}</dd></div>
        <div><dt>Amount</dt><dd>${money(order.amount, order.currency)}</dd></div>
        <div><dt>Ordered</dt><dd>${new Date(order.created_at).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" })}</dd></div>
      </dl>

      ${order.deliveries.length ? `
        <h3>Delivery</h3>
        <ul class="kt-order-deliveries">
          ${order.deliveries.map((delivery) => `
            <li>${escapeHTML(DELIVERY[delivery.channel]?.[delivery.state] || `${delivery.channel}: ${delivery.state}`)}</li>`).join("")}
        </ul>` : ""}

      ${order.status === "approved" && inviteUrl ? `
        <a class="kt-order-discord" href="${inviteUrl}" target="_blank" rel="noopener noreferrer">Join the Discord server</a>` : ""}
    </section>
  `;

  $("#receipt-form")?.addEventListener("submit", sendReceipt);
}

async function askOrderStatus(formData) {
  const session = await getDiscordSession();
  return callOrderStatus(formData, session?.access_token);
}

async function runForm(event, errorElement, busyLabel, action) {
  event.preventDefault();

  const button = event.currentTarget.querySelector("[type=submit]");
  const label = button.textContent;

  errorElement.textContent = "";
  button.disabled = true;
  button.textContent = busyLabel;

  try {
    await action(new FormData(event.currentTarget));
  } catch (error) {
    errorElement.textContent = error.message;
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
}

function lookUpOrder(event) {
  return runForm(event, $("#order-error"), "Finding your order...", async (form) => {
    shownOrder = null;
    requestNumber += 1;

    const result = $("#order-result");
    result.innerHTML = ORDER_SKELETON;

    let order;

    try {
      ({ order } = await askOrderStatus(form));
    } catch (error) {
      result.innerHTML = "";
      throw error;
    }

    showOrder(order);
  });
}

function sendReceipt(event) {
  return runForm(event, $("#receipt-error"), "Sending...", async (form) => {
    if (form.get("receipt").size > 5 * 1024 * 1024) {
      throw new Error("The receipt must be 5 MB or smaller.");
    }

    addCredentials(form);

    requestNumber += 1;
    const { order } = await askOrderStatus(form);
    requestNumber += 1;
    renderOrder(order);
    showHistory();
    toast("Receipt sent. We will check it soon.", "success");
  });
}

renderPage();
getDiscordSession().then(joinServerAfterConnect);

/** From an email link, checkout, or the last unfinished order on this device. */
function findOrderToShow() {
  const link = new URLSearchParams(window.location.hash.slice(1));

  if (link.has("ref") && link.has("key")) {
    // The key is private, so do not leave it in the address bar.
    window.history.replaceState(null, "", window.location.pathname);
    return { order_reference: link.get("ref"), key: link.get("key") };
  }

  const [open] = getOpenOrders();
  return getCurrentOrder() || (open && { order_reference: open.reference, key: open.key });
}

async function showFirstOrder() {
  const first = findOrderToShow();
  if (!first) return;

  $("#order-result").innerHTML = ORDER_SKELETON;

  try {
    await openOrder(first);
    if (first.isNew) toast("Order sent. We're checking your payment.", "success");
  } catch (error) {
    $("#order-result").innerHTML = "";
    $("#order-reference").value = first.order_reference;
    $("#order-error").textContent = error.message;
  }
}

showFirstOrder();
showHistory();
setInterval(updateLive, LIVE_INTERVAL_MS);
document.addEventListener("visibilitychange", updateLive);
