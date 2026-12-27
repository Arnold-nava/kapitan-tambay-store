import "../../styles/storefront.css";
import "../../styles/checkout.css";
import { createClient } from "@supabase/supabase-js";
import { smallImage } from "../../small-image.js";
import { toast } from "../../toast.js";
import { connectDiscord, joinServerAfterConnect } from "../discord/connect.js";
import { loadOpenOrders, orderUrl } from "../order/order-api.js";
import { rememberOrder, setCurrentOrder } from "../order/recent-orders.js";

const $ = (selector, root = document) => root.querySelector(selector);

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

const supabase = SUPABASE_URL && SUPABASE_KEY
  ? createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: "pkce"
      }
    })
  : null;

let product = null;
let paymentMethods = [];
let discordSession = null;

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function money(price, currency = "PHP") {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency,
    maximumFractionDigits: 0
  }).format(Number(price || 0));
}

function publicFile(bucket, path) {
  if (!path) return "";
  if (/^https?:\/\//i.test(path)) return path;

  return `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${path
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`;
}

function getDiscordIdentity(session = discordSession) {
  const user = session?.user;
  if (!user) return null;

  const identity = user.identities?.find(
    item => item.provider === "discord"
  );

  if (user.app_metadata?.provider === "discord" || identity) {
    return identity || {
      identity_data: user.user_metadata || {}
    };
  }

  return null;
}

function discordUsername() {
  const identity = getDiscordIdentity();
  const metadata = identity?.identity_data || {};

  return (
    metadata.username ||
    metadata.global_name ||
    metadata.user_name ||
    metadata.full_name ||
    metadata.name ||
    discordSession?.user?.user_metadata?.username ||
    "Discord account"
  );
}

function discordLogo() {
  return `
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="currentColor"
        d="M19.7 5.3A18.7 18.7 0 0 0 15.1 4l-.6 1.2a17 17 0 0 0-5 0L8.9 4a18.7 18.7 0 0 0-4.6 1.3C1.4 9.5.6 13.6 1 17.7a18.8 18.8 0 0 0 5.7 2.9l1.2-2a12 12 0 0 1-1.9-.9l.5-.4a13.4 13.4 0 0 0 13 0l.5.4a12 12 0 0 1-1.9.9l1.2 2a18.8 18.8 0 0 0 5.7-2.9c.5-4.8-.8-8.8-3.3-12.4ZM8.5 15.2c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2Zm7 0c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2Z"
      />
    </svg>
  `;
}

async function api(path) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`
    }
  });

  if (!response.ok) {
    throw new Error(`Store request failed: ${response.status}`);
  }

  return response.json();
}

function renderFatal(title, message) {
  document.body.innerHTML = `
    <main class="kt-checkout-error">
      <div class="kt-error-brand">
        <span class="brand-mark">KT</span>
        <strong>KAPITAN TAMBAY</strong>
      </div>

      <div class="kt-error-card">
        <span class="kt-error-icon">!</span>
        <h1>${escapeHTML(title)}</h1>
        <p>${escapeHTML(message)}</p>
        <a href="/">Return to store</a>
      </div>
    </main>
  `;
}

function renderPage() {
  const image = smallImage(publicFile("product-images", product.card_image_path));
  const finalPrice = product.discount_price ?? product.price;

  const hasDiscount =
    product.discount_price != null &&
    Number(product.discount_price) < Number(product.price);

  document.title = `Checkout — ${product.name} | KAPITAN TAMBAY`;

  document.body.innerHTML = `
    <div class="kt-checkout-page">

      <header class="kt-checkout-header">
        <a class="brand" href="/">
          <span class="brand-mark">KT</span>
          <span class="brand-name">KAPITAN <b>TAMBAY</b></span>
        </a>

        <a href="/" class="kt-back-link">
          <span>←</span> Back to product
        </a>
      </header>

      <main class="kt-checkout-main">

        <div class="kt-checkout-heading">
          <div>
            <p class="eyebrow">
              <span class="kt-checkout-step-dot"></span>
              ORDER / SECURE CHECKOUT
            </p>

            <h1>Complete your order.</h1>

            <p>
              Enter your details, follow the payment instructions,
              and submit your receipt for verification.
            </p>
          </div>

          <div class="kt-checkout-security">
            <span>✓</span>
            Secure order submission
          </div>
        </div>

        <div class="kt-checkout-layout">

          <section class="kt-form-card" id="checkout-form-card">

            <form id="checkout-form">

              <section class="kt-form-section">
                <div class="kt-section-heading">
                  <span class="kt-section-number">01</span>
                  <div>
                    <h2>Customer information</h2>
                    <p>Where should we send your purchase?</p>
                  </div>
                </div>

                <label for="checkout-email">
                  Email address <b>*</b>
                </label>

                <input
                  id="checkout-email"
                  type="email"
                  name="email"
                  placeholder="you@example.com"
                  autocomplete="email"
                  maxlength="254"
                  required
                >

                <p class="kt-field-help">
                  Your order updates and delivery details will be sent here.
                </p>

                <div class="kt-discord-card" id="discord-card">

                  <div class="kt-discord-top">
                    <span class="kt-discord-icon">
                      ${discordLogo()}
                    </span>

                    <div class="kt-discord-copy">
                      <strong>Discord account</strong>
                      <p id="discord-status">
                        Optional. You'll join our Discord server automatically, no invite needed. Your product role is added after we approve your payment.
                      </p>
                    </div>
                  </div>

                  <div id="discord-action" class="kt-discord-action"></div>

                </div>
              </section>

              <section class="kt-form-section">
                <div class="kt-section-heading">
                  <span class="kt-section-number">02</span>
                  <div>
                    <h2>Payment information</h2>
                    <p>Choose your payment method.</p>
                  </div>
                </div>

                <input
                  type="hidden"
                  id="payment-method"
                  name="payment_method"
                  value=""
                  required
                >

                <div
                  id="payment-method-options"
                  class="kt-payment-tabs"
                  role="tablist"
                  aria-label="Choose a payment method"
                >
                  <p class="kt-payment-empty">
                    Loading payment methods...
                  </p>
                </div>

                <div
                  id="payment-instructions"
                  class="kt-payment-instructions"
                ></div>

                <label for="payment-reference">
                  Payment reference
                  <span class="kt-optional">Optional</span>
                </label>

                <input
                  id="payment-reference"
                  type="text"
                  name="payment_reference"
                  maxlength="100"
                  placeholder="Enter your reference number"
                >
              </section>

              <section class="kt-form-section">
                <div class="kt-section-heading">
                  <span class="kt-section-number">03</span>
                  <div>
                    <h2>Payment receipt</h2>
                    <p>Upload proof of your payment.</p>
                  </div>
                </div>

                <label class="kt-upload-area" id="receipt-dropzone">
                  <input
                    id="payment-receipt"
                    type="file"
                    name="receipt"
                    accept=".jpg,.jpeg,.png,.webp,.pdf"
                    required
                  >

                  <span class="kt-upload-icon">↑</span>

                  <strong id="receipt-file-name">
                    Choose your receipt
                  </strong>

                  <small id="receipt-file-help">
                    Drag and drop or click to browse
                  </small>

                  <span class="kt-upload-formats">
                    JPG · PNG · WEBP · PDF
                    <i>Maximum 5 MB</i>
                  </span>
                </label>

                <p
                  class="kt-file-error"
                  id="receipt-error"
                  role="alert"
                  hidden
                ></p>
              </section>

              <section class="kt-form-section">
                <div class="kt-section-heading">
                  <span class="kt-section-number">04</span>
                  <div>
                    <h2>Review and confirm</h2>
                    <p>Read and accept the store policies.</p>
                  </div>
                </div>

                <label class="kt-policy">
                  <input
                    type="checkbox"
                    name="accepted_terms"
                    value="true"
                    required
                  >
                  <span>
                    I agree to the
                    <a href="/policies/terms.html"
                       target="_blank"
                       rel="noopener noreferrer">Terms of Service</a>.
                  </span>
                </label>

                <label class="kt-policy">
                  <input
                    type="checkbox"
                    name="accepted_privacy"
                    value="true"
                    required
                  >
                  <span>
                    I have read and accept the
                    <a href="/policies/privacy.html"
                       target="_blank"
                       rel="noopener noreferrer">Privacy Policy</a>.
                  </span>
                </label>
              </section>

              <p
                id="checkout-status"
                class="kt-checkout-status"
                role="status"
                aria-live="polite"
              ></p>

              <button
                id="checkout-submit"
                class="kt-submit-button"
                type="submit"
              >
                Submit order <span>↗</span>
              </button>

              <p class="kt-secure-note">
                Your payment is reviewed manually.
                Submitting a receipt does not mean your payment
                has already been approved.
              </p>

            </form>
          </section>

          <aside class="kt-order-card">

            <div class="kt-order-card-heading">
              <p class="eyebrow">YOUR ORDER</p>
              <span class="kt-order-number">01 ITEM</span>
            </div>

            <div class="kt-product-summary">
              ${
                image
                  ? `<img src="${escapeHTML(image)}"
                      alt="${escapeHTML(product.name)}">`
                  : `<div class="kt-product-placeholder">KT</div>`
              }

              <div>
                <h3>${escapeHTML(product.name)}</h3>
                <p>${escapeHTML(product.version_label || "Digital product")}</p>
                <span class="kt-digital-label">DIGITAL DOWNLOAD</span>
              </div>
            </div>

            <div class="kt-order-divider"></div>

            <div class="kt-price-row">
              <span>Regular price</span>
              <strong>${money(product.price, product.currency)}</strong>
            </div>

            ${
              hasDiscount
                ? `<div class="kt-price-row kt-discount-row">
                    <span>Discount</span>
                    <strong>
                      −${money(
                        Number(product.price) - Number(finalPrice),
                        product.currency
                      )}
                    </strong>
                  </div>`
                : ""
            }

            <div class="kt-total-row">
              <span>Total</span>
              <strong>${money(finalPrice, product.currency)}</strong>
            </div>

            <div class="kt-order-benefits">
              <div><span>✓</span><p>Digital download after payment approval.</p></div>
              <div><span>✓</span><p>No customer website account required.</p></div>
              <div><span>✓</span><p>Manual payment verification.</p></div>
            </div>

            ${
              product.delivery_note
                ? `<div class="kt-delivery-note">
                    <strong>Delivery information</strong>
                    <p>${escapeHTML(product.delivery_note)}</p>
                  </div>`
                : ""
            }

            <div class="kt-order-support">
              <span>Need help?</span>
              <p>
                Contact store support and include your order reference
                after submitting.
              </p>
            </div>

          </aside>
        </div>
      </main>

      <footer class="kt-checkout-footer">
        <span>© ${new Date().getFullYear()} KAPITAN TAMBAY</span>
        <span>DIGITAL PRODUCTS · CREATIVE WORKFLOWS</span>
      </footer>

    </div>
  `;

  bindEvents();
  renderPaymentMethods();
  renderDiscordState();
}

// PAYMENT METHODS

function renderPaymentMethods() {
  const input = $("#payment-method");
  const container = $("#payment-method-options");

  if (!input || !container) return;

  const enabled = paymentMethods
    .filter(method => method.enabled === true)
    .sort((a, b) =>
      Number(a.display_order || 0) -
      Number(b.display_order || 0)
    );

  input.value = "";

  if (!enabled.length) {
    container.innerHTML = `
      <p class="kt-payment-empty">
        No payment methods are currently available.
      </p>
    `;

    updatePaymentInstructions();
    return;
  }

  container.innerHTML = enabled.map(method => `
    <button
      type="button"
      class="kt-payment-tab"
      data-payment-method-id="${escapeHTML(method.id)}"
      aria-selected="false"
    >
      ${escapeHTML(method.name)}
    </button>
  `).join("");

  selectPaymentMethod(enabled[0].id);
}

function selectPaymentMethod(id) {
  const input = $("#payment-method");
  const container = $("#payment-method-options");

  if (!input || !container) return;

  const selected = paymentMethods.find(method =>
    String(method.id) === String(id) &&
    method.enabled === true
  );

  if (!selected) return;

  input.value = String(selected.id);

  container.querySelectorAll("[data-payment-method-id]").forEach(button => {
    const active =
      button.dataset.paymentMethodId === String(selected.id);

    button.classList.toggle("is-selected", active);
    button.setAttribute("aria-selected", String(active));
  });

  updatePaymentInstructions();
}

function updatePaymentInstructions(selectedId = $("#payment-method")?.value) {
  const instructions = $("#payment-instructions");
  const hiddenInput = $("#payment-method");

  if (!instructions) return;

  const method = paymentMethods.find(item =>
    String(item.id) === String(selectedId) &&
    item.enabled === true
  );

  if (!method) {
    if (hiddenInput) hiddenInput.value = "";

    instructions.innerHTML = `
      <div class="kt-payment-empty">
        <span>₱</span>
        <p>Select a payment method to view its QR code and payment details.</p>
      </div>
    `;
    return;
  }

  if (hiddenInput) {
    hiddenInput.value = String(method.id);
  }

  const qr = method.qr_path
    ? publicFile("payment-method-qr", method.qr_path)
    : "";

  const finalPrice = product.discount_price ?? product.price;

  instructions.innerHTML = `
    <div class="kt-pay-panel">
      ${qr ? `
        <div class="kt-pay-qr-wrap">
          <div class="kt-pay-qr-card">
            <img
              src="${escapeHTML(qr)}"
              alt="${escapeHTML(method.name)} QR code"
              loading="lazy"
            >
          </div>

          <button
            type="button"
            class="kt-save-qr-btn"
            data-download-qr="${escapeHTML(qr)}"
            data-download-name="${escapeHTML(method.name)}"
          >
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
              <polyline points="7 10 12 15 17 10"/>
              <line x1="12" y1="15" x2="12" y2="3"/>
            </svg>
            <span>Save QR</span>
          </button>
        </div>
      ` : ""}

      <div class="kt-pay-table">
        ${method.account_number ? `
          <div class="kt-pay-row">
            <span class="kt-pay-label">${escapeHTML(method.name)} number</span>
            <div class="kt-pay-value-group">
              <strong>${escapeHTML(method.account_number)}</strong>
              <button
                type="button"
                class="kt-pay-copy"
                data-copy-text="${escapeHTML(method.account_number)}"
              >
                Copy
              </button>
            </div>
          </div>
        ` : ""}

        ${method.account_name ? `
          <div class="kt-pay-row">
            <span class="kt-pay-label">Account name</span>
            <div class="kt-pay-value-group">
              <strong>${escapeHTML(method.account_name)}</strong>
            </div>
          </div>
        ` : ""}

        <div class="kt-pay-row">
          <span class="kt-pay-label">Send exactly</span>
          <div class="kt-pay-value-group">
            <strong class="kt-pay-amount">${money(finalPrice, product.currency)}</strong>
          </div>
        </div>
      </div>

      ${method.instructions ? `
        <p class="kt-pay-note">
          ${escapeHTML(method.instructions).replace(/\n/g, "<br>")}
        </p>
      ` : ""}
    </div>
  `;
}

// CLIPBOARD AND QR DOWNLOAD

async function copyPaymentText(value, button) {
  if (!value || !button) return;

  const originalText = button.textContent;

  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(value);
    } else {
      const textarea = document.createElement("textarea");
      textarea.value = value;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";

      document.body.appendChild(textarea);
      textarea.select();

      const copied = document.execCommand("copy");
      textarea.remove();

      if (!copied) {
        throw new Error("Clipboard copy failed.");
      }
    }

    button.textContent = "Copied!";
  } catch (error) {
    console.error("Copy failed:", error);
    button.textContent = "Failed";
  }

  setTimeout(() => {
    if (button.isConnected) {
      button.textContent = originalText;
    }
  }, 1500);
}

async function downloadPaymentQR(button) {
  const url = button.dataset.downloadQr;
  const name = button.dataset.downloadName || "payment";
  const originalHTML = button.innerHTML;

  if (!url) return;

  button.disabled = true;
  button.textContent = "Saving...";

  try {
    const response = await fetch(url);

    if (!response.ok) {
      throw new Error("Unable to download QR code.");
    }

    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);

    const extension = blob.type === "image/png"
      ? "png"
      : blob.type === "image/jpeg"
        ? "jpg"
        : blob.type === "image/webp"
          ? "webp"
          : "png";

    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = `${name.replace(/[^a-z0-9-_]/gi, "-")}-QR.${extension}`;

    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);

    button.textContent = "Saved!";
  } catch (error) {
    console.error("QR download failed:", error);
    button.textContent = "Failed";
    window.open(url, "_blank", "noopener,noreferrer");
  }

  setTimeout(() => {
    if (button.isConnected) {
      button.disabled = false;
      button.innerHTML = originalHTML;
    }
  }, 1800);
}

// DISCORD

function renderDiscordState() {
  const action = $("#discord-action");
  const status = $("#discord-status");

  if (!action || !status) return;

  if (getDiscordIdentity()) {
    action.innerHTML = `
      <div class="kt-discord-connected">
        <div class="kt-discord-connected-account">
          <span class="kt-discord-connected-check">✓</span>
          <div>
            <strong>${escapeHTML(discordUsername())}</strong>
            <small><i></i> Connected</small>
          </div>
        </div>

        <button
          type="button"
          class="kt-discord-disconnect"
          data-discord-disconnect
        >Disconnect</button>
      </div>
    `;

    status.textContent = "Your Discord account is connected.";
    status.classList.add("is-connected");
    return;
  }

  action.innerHTML = `
    <button
      type="button"
      id="discord-button"
      class="kt-discord-button"
    >
      ${discordLogo()} Connect &amp; join Discord
    </button>
  `;

  status.textContent =
    "Optional. You'll join our Discord server automatically, no invite needed. Your product role is added after we approve your payment.";

  status.classList.remove("is-connected");
}

async function startDiscordSignIn(button) {
  const status = $("#discord-status");

  if (!supabase) {
    if (status) status.textContent = "Discord sign-in is not configured.";
    return;
  }

  if (getDiscordIdentity()) {
    renderDiscordState();
    return;
  }

  button.disabled = true;
  button.innerHTML = `${discordLogo()} Connecting...`;

  if (status) status.textContent = "Opening Discord authorization...";

  const redirectTo =
    `${window.location.origin}/checkout?slug=${encodeURIComponent(product.slug)}`;

  const { error } = await connectDiscord(supabase, redirectTo);

  if (error) {
    console.error("Discord OAuth failed:", error);
    toast("Could not connect Discord. Please try again.");

    if (status) {
      status.textContent = error.message || "Unable to connect Discord.";
    }

    renderDiscordState();
  }
}

async function disconnectDiscord(button) {
  if (!supabase || !button) return;

  button.disabled = true;
  button.textContent = "Disconnecting...";

  const status = $("#discord-status");

  try {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) throw error;

    discordSession = null;
    renderDiscordState();
    toast("Discord disconnected.", "success");
  } catch (error) {
    console.error("Discord disconnect failed:", error);
    toast("Could not disconnect Discord. Please try again.");

    button.disabled = false;
    button.textContent = "Disconnect";

    if (status) {
      status.textContent = error.message || "Unable to disconnect Discord.";
    }
  }
}

// FORM EVENTS

function bindEvents() {
  const form = $("#checkout-form");
  const discordCard = $("#discord-card");
  const receiptInput = $("#payment-receipt");
  const dropzone = $("#receipt-dropzone");
  const paymentOptions = $("#payment-method-options");

  paymentOptions?.addEventListener("click", event => {
    const button = event.target.closest("[data-payment-method-id]");
    if (!button) return;

    selectPaymentMethod(button.dataset.paymentMethodId);
    saveDraft();
  });

  form?.addEventListener("input", saveDraft);

  $("#checkout-form")?.addEventListener("click", event => {
    const copyButton = event.target.closest("[data-copy-text]");
    const downloadButton = event.target.closest("[data-download-qr]");

    if (copyButton) {
      copyPaymentText(copyButton.dataset.copyText, copyButton);
    }

    if (downloadButton) {
      downloadPaymentQR(downloadButton);
    }
  });

  discordCard?.addEventListener("click", event => {
    const connectButton = event.target.closest("#discord-button");
    const disconnectButton = event.target.closest("[data-discord-disconnect]");

    if (connectButton) startDiscordSignIn(connectButton);
    if (disconnectButton) disconnectDiscord(disconnectButton);
  });

  receiptInput?.addEventListener("change", () => {
    setReceiptFile(receiptInput.files?.[0] || null);
  });

  dropzone?.addEventListener("dragover", event => {
    event.preventDefault();
    dropzone.classList.add("is-dragging");
  });

  dropzone?.addEventListener("dragleave", event => {
    if (!dropzone.contains(event.relatedTarget)) {
      dropzone.classList.remove("is-dragging");
    }
  });

  dropzone?.addEventListener("drop", event => {
    event.preventDefault();
    dropzone.classList.remove("is-dragging");

    const file = event.dataTransfer?.files?.[0];
    if (!file || !receiptInput) return;

    const transfer = new DataTransfer();
    transfer.items.add(file);
    receiptInput.files = transfer.files;

    setReceiptFile(file);
  });

  form?.addEventListener("submit", event => {
    event.preventDefault();
    submitOrder(form);
  });
}

function setReceiptFile(file) {
  const name = $("#receipt-file-name");
  const help = $("#receipt-file-help");
  const error = $("#receipt-error");
  const dropzone = $("#receipt-dropzone");
  const input = $("#payment-receipt");

  if (!name || !help || !error || !dropzone) return;

  error.hidden = true;
  error.textContent = "";
  dropzone.classList.remove("has-error", "has-file");

  if (!file) {
    name.textContent = "Choose your receipt";
    help.textContent = "Drag and drop or click to browse";
    return;
  }

  const validTypes = [
    "image/jpeg",
    "image/png",
    "image/webp",
    "application/pdf"
  ];

  if (!validTypes.includes(file.type)) {
    input.value = "";
    name.textContent = "Choose your receipt";
    help.textContent = "Drag and drop or click to browse";
    error.textContent = "Please select a JPG, PNG, WEBP, or PDF file.";
    error.hidden = false;
    dropzone.classList.add("has-error");
    return;
  }

  if (file.size < 1 || file.size > 5 * 1024 * 1024) {
    input.value = "";
    name.textContent = "Choose your receipt";
    help.textContent = "Drag and drop or click to browse";
    error.textContent = "Your receipt must be between 1 byte and 5 MB.";
    error.hidden = false;
    dropzone.classList.add("has-error");
    return;
  }

  name.textContent = file.name;
  help.textContent =
    `${(file.size / 1024 / 1024).toFixed(2)} MB · Ready to upload`;

  dropzone.classList.add("has-file");
}

// DRAFT

const draftKey = () => `kt-checkout-${product.slug}`;

function readDraft() {
  try {
    return JSON.parse(sessionStorage.getItem(draftKey())) || {};
  } catch {
    return {};
  }
}

/**
 * Survives a reload or the trip to Discord. Forgotten when the tab closes.
 * Browsers do not allow the receipt file to be restored.
 */
function saveDraft() {
  const draft = {
    email: $("#checkout-email").value,
    payment_reference: $("[name=payment_reference]").value,
    payment_method: $("#payment-method").value,
    // Sending twice with the same key returns the first order.
    order_key: readDraft().order_key || crypto.randomUUID()
  };

  try {
    sessionStorage.setItem(draftKey(), JSON.stringify(draft));
  } catch {
    // Private browsing can block storage. Checkout still works.
  }

  return draft;
}

function restoreDraft() {
  const draft = readDraft();

  $("#checkout-email").value = draft.email || "";
  $("[name=payment_reference]").value = draft.payment_reference || "";
  if (draft.payment_method) selectPaymentMethod(draft.payment_method);
}

// ORDER SUBMISSION

async function submitOrder(form) {
  const status = $("#checkout-status");
  const button = $("#checkout-submit");
  const file = $("#payment-receipt")?.files?.[0];

  if (!status || !button) return;

  if (!file) {
    status.textContent = "Please upload your payment receipt.";
    return;
  }

  const validTypes = [
    "image/jpeg",
    "image/png",
    "image/webp",
    "application/pdf"
  ];

  if (
    file.size < 1 ||
    file.size > 5 * 1024 * 1024 ||
    !validTypes.includes(file.type)
  ) {
    status.textContent =
      "Please upload a valid JPG, PNG, WEBP, or PDF receipt up to 5 MB.";
    return;
  }

  const selectedMethod = paymentMethods.find(method =>
    String(method.id) === String($("#payment-method")?.value) &&
    method.enabled === true
  );

  if (!selectedMethod) {
    status.textContent = "Please choose an available payment method.";
    return;
  }

  if (!supabase || !SUPABASE_URL || !SUPABASE_KEY) {
    status.textContent = "Store configuration is missing.";
    return;
  }

  button.disabled = true;
  button.textContent = "Submitting order...";
  status.textContent = "";
  const hideBusy = showBusy();

  try {
    const formData = new FormData(form);
    formData.set("product_slug", product.slug);
    formData.set("order_key", saveDraft().order_key);

    const headers = { apikey: SUPABASE_KEY };

    if (getDiscordIdentity() && discordSession?.access_token) {
      headers.Authorization = `Bearer ${discordSession.access_token}`;
    }

    const response = await fetch(
      `${SUPABASE_URL}/functions/v1/submit-order`,
      {
        method: "POST",
        headers,
        body: formData
      }
    );

    const result = await response.json().catch(() => ({}));

    if (response.status === 409 && result.open_order) {
      hideBusy();
      rememberOrder(result.open_order.order_reference, product.name, result.open_order.order_key);
      showOpenOrder(result.open_order, false);
      return;
    }

    if (!response.ok || !result.success) {
      throw new Error(
        result.error || result.message || "Unable to submit your order."
      );
    }

    rememberOrder(result.order_reference, product.name, result.order_key);
    setCurrentOrder({
      order_reference: result.order_reference,
      key: result.order_key,
      isNew: true
    });
    sessionStorage.removeItem(draftKey());
    hideBusy();
    // Back must not return to the form and send the order twice.
    window.location.replace("/order");
  } catch (error) {
    hideBusy();
    console.error("Checkout submission failed:", error);

    // fetch throws a TypeError when the connection fails.
    status.textContent = error instanceof TypeError
      ? "The connection was lost. Check your internet and send it again. We won't create a second order."
      : error.message || "Something went wrong. Please try again.";

    button.disabled = false;
    button.innerHTML = `Submit order <span>↗</span>`;
  }
}

/** Covers the page while the receipt uploads, so nobody leaves too early. */
function showBusy() {
  const cover = document.createElement("div");
  cover.className = "kt-busy";
  cover.setAttribute("role", "status");
  cover.innerHTML = `
    <div>
      <span class="kt-spinner"></span>
      <strong>Sending your order</strong>
      <p>We're uploading your receipt. Please keep this page open.</p>
    </div>`;
  document.body.append(cover);

  const warn = (event) => event.preventDefault();
  window.addEventListener("beforeunload", warn);

  return () => {
    window.removeEventListener("beforeunload", warn);
    cover.remove();
  };
}

/** Replaces the form when this product already has an unfinished order. */
function showOpenOrder(order, canOrderAgain) {
  const card = $("#checkout-form-card");
  const form = $("#checkout-form");
  const needsReceipt = order.status === "receipt_needed";

  const notice = document.createElement("div");
  notice.className = "kt-open-order";
  notice.innerHTML = `
    <h2>${needsReceipt ? "We need a new receipt" : "You already ordered this"}</h2>
    <p>${needsReceipt
      ? "We couldn't confirm the receipt for your order. Send a new one there. You don't need to pay or order again."
      : "We're still checking your payment. You don't need to order again."}</p>
    <p class="kt-open-order-reference">Order ${escapeHTML(order.order_reference)}</p>
    <a class="kt-submit-button" href="${escapeHTML(orderUrl(order.order_reference, order.order_key))}">
      ${needsReceipt ? "Send a new receipt" : "View your order"}
    </a>
    ${canOrderAgain
      ? `<button type="button" class="kt-order-again">This is a different order</button>`
      : ""}`;

  form.hidden = true;
  card.prepend(notice);

  $(".kt-order-again", notice)?.addEventListener("click", () => {
    notice.remove();
    form.hidden = false;
    $("#checkout-email").focus();
  });
}

// INITIALIZATION

async function initialize() {
  if (!SUPABASE_URL || !SUPABASE_KEY || !supabase) {
    renderFatal(
      "Store configuration is missing.",
      "Please check the storefront Supabase environment variables."
    );
    return;
  }

  const slug = new URLSearchParams(window.location.search).get("slug");

  if (!slug || !/^[a-z0-9-]{2,80}$/i.test(slug)) {
    renderFatal(
      "No product selected.",
      "Return to the store and select a product before checking out."
    );
    return;
  }

  try {
    const [products, settings, openOrders] = await Promise.all([
      api(
        `products?select=*&slug=eq.${encodeURIComponent(slug)}&is_active=eq.true&limit=1`
      ),
      api("site_settings?select=value&key=eq.payment_methods"),
      loadOpenOrders()
    ]);

    product = products[0];

    if (!product) {
      throw new Error("This product is unavailable.");
    }

    paymentMethods = Array.isArray(settings?.[0]?.value)
      ? settings[0].value
      : [];

    const { data, error } = await supabase.auth.getSession();

    if (error) {
      console.error("Discord session error:", error);
    }

    discordSession = data?.session || null;
    joinServerAfterConnect(discordSession);

    renderPage();
    restoreDraft();

    const openOrder = openOrders.find((order) =>
      order.product_name === product.name &&
      ["pending_review", "receipt_needed"].includes(order.status)
    );
    if (openOrder) showOpenOrder(openOrder, true);

    supabase.auth.onAuthStateChange((_event, session) => {
      discordSession = session;
      renderDiscordState();
    });
  } catch (error) {
    console.error("Checkout initialization failed:", error);

    renderFatal(
      "Unable to load checkout.",
      error.message || "Please return to the store and try again."
    );
  }
}

initialize();