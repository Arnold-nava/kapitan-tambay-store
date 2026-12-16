
import "./styles.css";
import "./checkout.css";

import { createClient } from "@supabase/supabase-js";

const $ = (selector, root = document) => root.querySelector(selector);

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: "pkce"
  }
});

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

  if (/^https?:\/\//i.test(path)) {
    return path;
  }

  return `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${path
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`;
}

function getDiscordIdentity() {
  return discordSession?.user?.identities?.find(
    identity => identity.provider === "discord"
  ) || null;
}

async function api(path) {
  const response = await fetch(
    `${SUPABASE_URL}/rest/v1/${path}`,
    {
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`
      }
    }
  );

  if (!response.ok) {
    throw new Error(`Store request failed: ${response.status}`);
  }

  return response.json();
}

function renderPage() {
  const image = publicFile(
    "product-images",
    product.card_image_path
  );

  const finalPrice = product.discount_price ?? product.price;

  document.title =
    `Checkout — ${product.name} | KAPITAN TAMBAY`;

  document.body.innerHTML = `
    <div class="kt-checkout">

      <header class="kt-checkout-header">
        <a class="brand" href="/">
          <span class="brand-mark">KT</span>
          <span class="brand-name">KAPITAN <b>TAMBAY</b></span>
        </a>

        <a href="/" class="kt-back-link">
          ← Back to store
        </a>
      </header>

      <main class="kt-checkout-main">

        <div class="kt-checkout-heading">
          <p class="eyebrow">ORDER / CHECKOUT</p>
          <h1>Complete your order.</h1>
          <p>
            You're one step away. Submit your payment details
            to complete your order.
          </p>
        </div>

        <div class="kt-checkout-layout">

          <section class="kt-form-card">

            <form id="checkout-form">

              <div class="kt-section-heading">
                <span>01</span>
                <div>
                  <h2>Customer information</h2>
                  <p>Where should we send your purchase?</p>
                </div>
              </div>

              <label for="checkout-email">
                Email address
              </label>

              <input
                id="checkout-email"
                type="email"
                name="email"
                placeholder="you@example.com"
                autocomplete="email"
                required
              >

              <div class="kt-discord-card">
                <div class="kt-discord-info">
                  <div class="kt-discord-icon">D</div>
                  <div>
                    <strong>Connect Discord</strong>
                    <p id="discord-status">
                      Optional. Connect your Discord account.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  id="discord-button"
                  class="kt-discord-button"
                >
                  Connect
                </button>
              </div>

              <div class="kt-section-heading">
                <span>02</span>
                <div>
                  <h2>Payment information</h2>
                  <p>Choose how you want to pay.</p>
                </div>
              </div>

              <label for="payment-method">
                Payment method
              </label>

              <select
                id="payment-method"
                name="payment_method"
                required
              >
                <option value="">Loading payment methods...</option>
              </select>

              <div
                id="payment-instructions"
                class="kt-payment-instructions"
              >
                Select a payment method to view its instructions.
              </div>

              <label for="payment-reference">
                Payment reference
                <span class="kt-optional">(Optional)</span>
              </label>

              <input
                id="payment-reference"
                type="text"
                name="payment_reference"
                maxlength="100"
                placeholder="Enter payment reference number"
              >

              <label for="payment-receipt">
                Upload payment receipt
              </label>

              <div class="kt-upload-area">
                <input
                  id="payment-receipt"
                  type="file"
                  name="receipt"
                  accept=".jpg,.jpeg,.png,.webp,.pdf"
                  required
                >

                <div class="kt-upload-content">
                  <span class="kt-upload-icon">↑</span>
                  <strong>Choose your receipt</strong>
                  <small>
                    JPG, PNG, WEBP or PDF · Maximum 5 MB
                  </small>
                </div>
              </div>

              <div class="kt-section-heading">
                <span>03</span>
                <div>
                  <h2>Review and confirm</h2>
                  <p>Accept the policies to submit your order.</p>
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
                  <a href="/policies/terms.html" target="_blank">
                    Terms of Service
                  </a>.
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
                  <a href="/policies/privacy.html" target="_blank">
                    Privacy Policy
                  </a>.
                </span>
              </label>

              <p
                id="checkout-status"
                class="kt-checkout-status"
                role="status"
              ></p>

              <button
                id="checkout-submit"
                class="kt-submit-button"
                type="submit"
              >
                Submit order <span>↗</span>
              </button>

              <p class="kt-secure-note">
                Payments are reviewed manually. Your order
                will remain pending until an admin approves it.
              </p>

            </form>
          </section>

          <aside class="kt-order-card">

            <p class="eyebrow">ORDER SUMMARY</p>

            <div class="kt-product-summary">

              ${
                image
                  ? `<img
                      src="${escapeHTML(image)}"
                      alt="${escapeHTML(product.name)}"
                    >`
                  : `<div class="kt-product-placeholder">KT</div>`
              }

              <div>
                <h3>${escapeHTML(product.name)}</h3>
                <p>
                  ${escapeHTML(
                    product.version_label || "Digital product"
                  )}
                </p>
              </div>

            </div>

            <div class="kt-price-row">
              <span>Original price</span>
              <strong>
                ${money(product.price, product.currency)}
              </strong>
            </div>

            ${
              product.discount_price != null
                ? `
                  <div class="kt-price-row kt-discount-row">
                    <span>Discounted price</span>
                    <strong>
                      ${money(finalPrice, product.currency)}
                    </strong>
                  </div>
                `
                : ""
            }

            <div class="kt-total-row">
              <span>Total</span>
              <strong>
                ${money(finalPrice, product.currency)}
              </strong>
            </div>

            <div class="kt-benefit">
              <span>✓</span>
              <p>Digital download after payment approval.</p>
            </div>

            <div class="kt-benefit">
              <span>✓</span>
              <p>No customer account required.</p>
            </div>

            <div class="kt-benefit">
              <span>✓</span>
              <p>Manual payment verification for every order.</p>
            </div>

          </aside>

        </div>
      </main>

      <footer class="kt-checkout-footer">
        <span>
          © ${new Date().getFullYear()} KAPITAN TAMBAY
        </span>
        <span>Digital products · Creative workflows</span>
      </footer>

    </div>
  `;

  bindEvents();
  renderPaymentMethods();
  renderDiscordState();
}

function renderPaymentMethods() {
  const select = $("#payment-method");

  const enabled = paymentMethods
    .filter(method => method.enabled === true)
    .sort((a, b) =>
      Number(a.display_order || 0) -
      Number(b.display_order || 0)
    );

  select.innerHTML = `
    <option value="">Choose payment method</option>

    ${enabled.map(method => `
      <option value="${escapeHTML(method.id)}">
        ${escapeHTML(method.name)}
      </option>
    `).join("")}
  `;

  if (!enabled.length) {
    select.innerHTML = `
      <option value="">No payment methods available</option>
    `;
  }
}

function updatePaymentInstructions() {
  const selected = paymentMethods.find(method =>
    method.id === $("#payment-method").value &&
    method.enabled === true
  );

  const container = $("#payment-instructions");

  if (!selected) {
    container.innerHTML = `
      <p>Select a payment method to view its instructions.</p>
    `;
    return;
  }

  const qr = publicFile(
    "payment-method-qr",
    selected.qr_path
  );

  container.innerHTML = `
    ${
      qr
        ? `<img
            class="kt-payment-qr"
            src="${escapeHTML(qr)}"
            alt="${escapeHTML(selected.name)} QR code"
          >`
        : ""
    }

    <h3>${escapeHTML(selected.name)}</h3>

    ${
      selected.account_name
        ? `
          <div class="kt-account-detail">
            <span>Account name</span>
            <strong>${escapeHTML(selected.account_name)}</strong>
          </div>
        `
        : ""
    }

    ${
      selected.account_number
        ? `
          <div class="kt-account-detail">
            <span>Account number</span>
            <strong>${escapeHTML(selected.account_number)}</strong>
          </div>
        `
        : ""
    }

    ${
      selected.instructions
        ? `<p class="kt-method-note">
            ${escapeHTML(selected.instructions).replace(/\n/g, "<br>")}
          </p>`
        : ""
    }
  `;
}

function renderDiscordState() {
  const button = $("#discord-button");
  const status = $("#discord-status");

  if (!button || !status) return;

  if (getDiscordIdentity()) {
    button.disabled = true;
    button.textContent = "✓ Connected";
    status.textContent = "Your Discord account is connected.";
  } else {
    button.disabled = false;
    button.textContent = "Connect";
    status.textContent = "Optional. Connect your Discord account.";
  }
}

function bindEvents() {
  $("#payment-method").addEventListener(
    "change",
    updatePaymentInstructions
  );

  $("#discord-button").addEventListener("click", async () => {
    const button = $("#discord-button");
    const status = $("#discord-status");

    button.disabled = true;
    button.textContent = "Connecting...";
    status.textContent = "Opening Discord authorization...";

    const { error } = await supabase.auth.signInWithOAuth({
      provider: "discord",
      options: {
        redirectTo: window.location.href,
        scopes: "identify"
      }
    });

    if (error) {
      status.textContent = error.message;
      button.disabled = false;
      button.textContent = "Connect";
    }
  });

  $("#checkout-form").addEventListener("submit", event => {
    event.preventDefault();
    submitOrder(event.currentTarget);
  });

  $("#payment-receipt").addEventListener("change", event => {
    const file = event.target.files?.[0];
    const content = $(".kt-upload-content");

    if (!file || !content) return;

    content.querySelector("strong").textContent = file.name;
    content.querySelector("small").textContent =
      `${(file.size / 1024 / 1024).toFixed(2)} MB`;
  });
}

async function submitOrder(form) {
  const status = $("#checkout-status");
  const button = $("#checkout-submit");
  const file = $("#payment-receipt").files[0];

  if (!file) {
    status.textContent = "Please upload your payment receipt.";
    return;
  }

  if (file.size < 1 || file.size > 5 * 1024 * 1024) {
    status.textContent = "Your receipt must be between 1 byte and 5 MB.";
    return;
  }

  const allowedTypes = [
    "image/jpeg",
    "image/png",
    "image/webp",
    "application/pdf"
  ];

  if (!allowedTypes.includes(file.type)) {
    status.textContent =
      "Please upload a JPG, PNG, WEBP, or PDF file.";
    return;
  }

  const selectedMethod = paymentMethods.find(method =>
    method.id === $("#payment-method").value &&
    method.enabled === true
  );

  if (!selectedMethod) {
    status.textContent = "Please choose an available payment method.";
    return;
  }

  button.disabled = true;
  button.textContent = "Submitting...";
  status.textContent = "Submitting your order. Please wait.";

  try {
    const formData = new FormData(form);

    // The server reads this exact field.
    formData.append("product_slug", product.slug);

    const headers = {
      apikey: SUPABASE_KEY
    };

    if (getDiscordIdentity() && discordSession?.access_token) {
      headers.Authorization =
        `Bearer ${discordSession.access_token}`;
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

    if (!response.ok || !result.success) {
      throw new Error(
        result.error ||
        result.message ||
        "Unable to submit your order."
      );
    }

    showSuccess(result.order_reference);

  } catch (error) {
    console.error("Checkout submission failed:", error);

    status.textContent =
      error.message || "Something went wrong. Please try again.";

    button.disabled = false;
    button.innerHTML = 'Submit order <span>↗</span>';
  }
}

function showSuccess(reference) {
  $(".kt-form-card").innerHTML = `
    <div class="kt-success">

      <div class="kt-success-icon">✓</div>

      <p class="eyebrow">ORDER SUBMITTED</p>

      <h2>Your order is under review.</h2>

      <p>
        We received your order and payment receipt.
        Your payment has not yet been approved.
      </p>

      <div class="kt-reference">
        <span>YOUR ORDER REFERENCE</span>
        <strong>${escapeHTML(reference)}</strong>

        <button type="button" id="copy-reference">
          Copy reference
        </button>
      </div>

      <p class="kt-success-note">
        Keep your order reference. Your download will be
        delivered after your payment has been approved.
      </p>

      <a href="/" class="kt-submit-button">
        Back to store
      </a>

    </div>
  `;

  $("#copy-reference").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(reference);
      $("#copy-reference").textContent = "Copied!";
    } catch {
      $("#copy-reference").textContent = reference;
    }
  });
}

async function initialize() {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    document.body.innerHTML = `
      <main class="kt-checkout-error">
        <h1>Store configuration is missing.</h1>
        <p>Check your Supabase environment variables.</p>
      </main>
    `;
    return;
  }

  const slug = new URLSearchParams(location.search).get("slug");

  if (!slug) {
    document.body.innerHTML = `
      <main class="kt-checkout-error">
        <h1>No product selected.</h1>
        <a href="/">Return to store</a>
      </main>
    `;
    return;
  }

  try {
    const [products, settings] = await Promise.all([
      api(
        `products?select=*&slug=eq.${encodeURIComponent(slug)}&is_active=eq.true`
      ),
      api("site_settings?select=value&key=eq.payment_methods")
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

    supabase.auth.onAuthStateChange((_event, session) => {
      discordSession = session;
      renderDiscordState();
    });

    renderPage();

  } catch (error) {
    console.error("Checkout initialization failed:", error);

    document.body.innerHTML = `
      <main class="kt-checkout-error">
        <h1>Unable to load checkout.</h1>
        <p>${escapeHTML(error.message)}</p>
        <a href="/">Return to store</a>
      </main>
    `;
  }
}

initialize();
