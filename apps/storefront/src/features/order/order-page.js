import "../../styles/storefront.css";
import "../../styles/checkout.css";
import "../../styles/order.css";
import { toast } from "../../toast.js";
import { getRecentOrders, rememberOrder } from "./recent-orders.js";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

const $ = (selector) => document.querySelector(selector);

let credentials = null;

const STATUS = {
  pending_review: {
    title: "Payment under review",
    text: "We received your receipt and will check it soon. You don't need to do anything yet.",
    tone: "waiting",
  },
  receipt_needed: {
    title: "We need a new receipt",
    text: "We couldn't verify the receipt you sent. Upload a new one below.",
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

  document.title = "Track your order | KAPITAN TAMBAY";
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
        <h1>Track your order</h1>
        <p class="kt-order-intro">
          Check your payment status, download your product, or send a new receipt.
        </p>

        <section class="kt-form-card">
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

          ${recent.length > 1 ? `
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

        <div id="order-result" aria-live="polite"></div>

        <p class="kt-order-help">
          Need help? Read the <a href="/#faq">FAQ</a> or
          <a href="/policies/support.html">contact support</a>.
        </p>
      </main>
    </div>
  `;

  $("#order-form").addEventListener("submit", lookUpOrder);

  $(".kt-recent")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-reference]");
    if (!button) return;
    $("#order-reference").value = button.dataset.reference;
    $("#order-email").focus();
  });
}

function renderOrder(order) {
  const status = STATUS[order.status] || {
    title: order.status,
    text: "",
    tone: "waiting",
  };
  const downloadUrl = safeUrl(order.download_url);
  const inviteUrl = safeUrl(order.discord_invite_url);

  $("#order-result").innerHTML = `
    <section class="kt-form-card kt-order-result">
      <p class="kt-order-state" data-tone="${status.tone}">${escapeHTML(status.title)}</p>
      <h2>${escapeHTML(order.product_name)}</h2>
      <p>${escapeHTML(status.text)}</p>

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

async function callOrderStatus(formData) {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    throw new Error("Store configuration is missing.");
  }

  let response;

  try {
    response = await fetch(`${SUPABASE_URL}/functions/v1/order-status`, {
      method: "POST",
      headers: { apikey: SUPABASE_KEY },
      body: formData,
    });
  } catch {
    throw new Error("We can't reach the store. Check your connection and try again.");
  }

  const result = await response.json().catch(() => ({}));

  if (!response.ok || !result.order) {
    throw new Error(result.error || "We could not load your order. Please try again.");
  }

  return result.order;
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
    const result = $("#order-result");
    result.innerHTML = `
      <div class="kt-form-card kt-order-result" role="status" aria-label="Finding your order">
        <div class="skeleton skeleton-title"></div>
        <div class="skeleton skeleton-line"></div>
        <div class="skeleton skeleton-button"></div>
      </div>`;

    let order;

    try {
      order = await callOrderStatus(form);
    } catch (error) {
      result.innerHTML = "";
      throw error;
    }

    credentials = {
      email: form.get("email"),
      order_reference: form.get("order_reference"),
    };

    rememberOrder(order.order_reference, order.product_name);
    renderOrder(order);
  });
}

function sendReceipt(event) {
  return runForm(event, $("#receipt-error"), "Sending...", async (form) => {
    if (form.get("receipt").size > 5 * 1024 * 1024) {
      throw new Error("The receipt must be 5 MB or smaller.");
    }

    form.set("email", credentials.email);
    form.set("order_reference", credentials.order_reference);

    renderOrder(await callOrderStatus(form));
    toast("Receipt sent. We will check it soon.", "success");
  });
}

renderPage();
