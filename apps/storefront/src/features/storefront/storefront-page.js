
import "../../styles/storefront.css";
import { createClient } from "@supabase/supabase-js";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

const productGrid = $("#product-grid");
const sampleTrack = $("#sample-track");
const detailSection = $("#product-detail");
const detailContent = $("#product-detail-content");

const supabaseAuth = SUPABASE_URL && SUPABASE_KEY
  ? createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: "pkce"
      }
    })
  : null;

let discordSession = null;
let products = [];
let samples = [];
let activeFilter = "all";
let currentProduct = null;
let paymentMethods = [];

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

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function publicFile(bucket, path) {
  if (!path) return "";
  if (/^https?:\/\//i.test(path)) return path;

  return `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${path
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`;
}

function money(price, currency = "PHP") {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency,
    maximumFractionDigits: 0
  }).format(Number(price || 0));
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

// DISCORD AUTH

function discordLogo() {
  return `
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor"
        d="M19.7 5.3A18.7 18.7 0 0 0 15.1 4l-.6 1.2a17 17 0 0 0-5 0L8.9 4a18.7 18.7 0 0 0-4.6 1.3C1.4 9.5.6 13.6 1 17.7a18.8 18.8 0 0 0 5.7 2.9l1.2-2a12 12 0 0 1-1.9-.9l.5-.4a13.4 13.4 0 0 0 13 0l.5.4a12 12 0 0 1-1.9.9l1.2 2a18.8 18.8 0 0 0 5.7-2.9c.5-4.8-.8-8.8-3.3-12.4ZM8.5 15.2c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2Zm7 0c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2Z"/>
    </svg>
  `;
}

function discordUsername() {
  const identity = getDiscordIdentity();
  const metadata = identity?.identity_data || {};

  return (
    metadata.username ||
    metadata.user_name ||
    metadata.full_name ||
    metadata.name ||
    "Discord account"
  );
}

function discordConnectedMarkup() {
  return `
    <div class="discord-connected-row">
      <div class="discord-connected-account">
        <span class="discord-connected-icon">${discordLogo()}</span>
        <span class="discord-connected-copy">
          <strong>${escapeHTML(discordUsername())}</strong>
          <small><i></i> Connected</small>
        </span>
      </div>
      <button
        type="button"
        class="discord-disconnect-button"
        data-discord-disconnect>
        Disconnect
      </button>
    </div>
  `;
}

function renderDiscordConnectionState() {
  const button = $("#discord-connect-button");
  const status = $("#discord-connect-status");
  const identity = getDiscordIdentity();

  if (button && status) {
    if (identity) {
      button.hidden = true;

      let connected = $("#discord-connected-state");

      if (!connected) {
        button.insertAdjacentHTML(
          "afterend",
          `<div id="discord-connected-state">${discordConnectedMarkup()}</div>`
        );
      } else {
        connected.innerHTML = discordConnectedMarkup();
      }

      status.textContent = "Your Discord account is connected.";
      status.classList.add("is-connected");
    } else {
      $("#discord-connected-state")?.remove();

      button.hidden = false;
      button.disabled = false;
      button.innerHTML = `${discordLogo()} Sign in with Discord`;

      status.textContent =
        "Optional. Connect your Discord account before placing your order.";

      status.classList.remove("is-connected");
    }
  }

  const navDiscordButton = $("#nav-discord-connect");
  const navDiscordLabel = $("#nav-discord-label");
  const navDisconnectButton = $("#nav-discord-disconnect");

  if (navDiscordButton && navDiscordLabel) {
    if (identity) {
      navDiscordLabel.textContent = discordUsername();
      navDiscordButton.classList.add("is-connected");
      navDiscordButton.title = "Discord account connected";

      if (navDisconnectButton) {
        navDisconnectButton.hidden = false;
      }
    } else {
      navDiscordLabel.textContent = "Connect Discord";
      navDiscordButton.classList.remove("is-connected");
      navDiscordButton.title = "Connect your Discord account";

      if (navDisconnectButton) {
        navDisconnectButton.hidden = true;
      }
    }
  }

  renderPurchaseDiscordState();
}

function renderPurchaseDiscordState() {
  const button = $("#purchase-discord-connect-button");
  const status = $("#purchase-discord-status");
  const identity = getDiscordIdentity();

  if (!button || !status) return;

  if (identity) {
    button.hidden = true;

    let connected = $("#purchase-discord-connected-state");

    if (!connected) {
      button.insertAdjacentHTML(
        "afterend",
        `<div id="purchase-discord-connected-state">
          ${discordConnectedMarkup()}
        </div>`
      );
    } else {
      connected.innerHTML = discordConnectedMarkup();
    }

    status.textContent = "Your Discord account is connected.";
    status.classList.add("is-connected");
  } else {
    $("#purchase-discord-connected-state")?.remove();

    button.hidden = false;
    button.disabled = false;
    button.innerHTML = `${discordLogo()} Continue with Discord`;

    status.textContent = "Connect your Discord account.";
    status.classList.remove("is-connected");
  }
}

async function disconnectDiscord(button) {
  if (!supabaseAuth || !button) return;

  const originalText = button.textContent;

  button.disabled = true;
  button.textContent = "Disconnecting...";

  try {
    const { error } = await supabaseAuth.auth.signOut({
      scope: "local"
    });

    if (error) throw error;

    discordSession = null;
    renderDiscordConnectionState();
  } catch (error) {
    console.error("Discord disconnect failed:", error);

    button.disabled = false;
    button.textContent = originalText;

    const status =
      $("#discord-connect-status") ||
      $("#purchase-discord-status");

    if (status) {
      status.textContent =
        error.message || "Unable to disconnect Discord. Please try again.";
      status.classList.remove("is-connected");
    }
  }
}

document.addEventListener("click", event => {
  const button = event.target.closest("[data-discord-disconnect]");
  if (!button) return;

  disconnectDiscord(button);
});

async function initializeDiscordAuth() {
  if (!supabaseAuth) return;

  const { data, error } = await supabaseAuth.auth.getSession();

  if (error) {
    console.error("Discord session error:", error);
  }

  discordSession = data?.session || null;

  renderDiscordConnectionState();

  supabaseAuth.auth.onAuthStateChange((_event, session) => {
    discordSession = session;
    renderDiscordConnectionState();
  });
}

async function startDiscordSignIn(button, status) {
  if (!supabaseAuth) {
    if (status) {
      status.textContent = "Discord sign-in is not configured.";
    }
    return;
  }

  if (getDiscordIdentity()) {
    if (status) {
      status.textContent = "Your Discord account is already connected.";
    }
    return;
  }

  button.disabled = true;
  button.innerHTML = `${discordLogo()} Connecting...`;

  if (status) {
    status.textContent = "Opening Discord authorization...";
  }

  const { error } = await supabaseAuth.auth.signInWithOAuth({
    provider: "discord",
    options: {
      redirectTo: window.location.href,
      scopes: "identify"
    }
  });

  if (error) {
    console.error("Discord OAuth error:", error);

    if (status) {
      status.textContent = error.message || "Unable to connect Discord.";
    }

    button.disabled = false;
    button.innerHTML = `${discordLogo()} Continue with Discord`;
  }
}

// PAYMENT METHODS

function renderPaymentMethodOptions() {
  const container = $("#payment-method-options");
  const hiddenInput = $("#payment-method");

  if (!container || !hiddenInput) return;

  const enabledMethods = paymentMethods
    .filter(method => method.enabled === true)
    .sort((a, b) =>
      Number(a.display_order || 0) - Number(b.display_order || 0)
    );

  const previousSelection = enabledMethods.some(method =>
    String(method.id) === String(hiddenInput.value)
  ) ? String(hiddenInput.value) : "";

  hiddenInput.value = previousSelection;

  if (!enabledMethods.length) {
    container.innerHTML = `
      <p class="payment-method-empty">
        No payment methods are available right now.
      </p>
    `;

    updatePaymentInstructions();
    return;
  }

  container.innerHTML = enabledMethods.map(method => {
    const selected = String(method.id) === previousSelection;

    return `
      <button
        type="button"
        class="filter-tab payment-method-button${selected ? " active" : ""}"
        data-payment-method-id="${escapeHTML(method.id)}"
        aria-pressed="${String(selected)}">
        ${escapeHTML(method.name)}
      </button>
    `;
  }).join("");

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
      <p>Select a payment method to view its QR code and payment details.</p>
    `;
    return;
  }

  if (hiddenInput) {
    hiddenInput.value = String(method.id);
  }

  const qr = method.qr_path
    ? publicFile("payment-method-qr", method.qr_path)
    : "";

  instructions.innerHTML = `
    <div class="checkout-payment-details">
      ${qr ? `
        <div class="checkout-payment-qr">
          <img
            src="${escapeHTML(qr)}"
            alt="${escapeHTML(method.name)} QR code">
        </div>
      ` : ""}

      <h3>${escapeHTML(method.name)}</h3>

      ${method.account_number ? `
        <div class="checkout-account-detail">
          <span>Account number</span>
          <strong>${escapeHTML(method.account_number)}</strong>
        </div>
      ` : ""}

      ${method.account_name ? `
        <div class="checkout-account-detail">
          <span>Account name</span>
          <strong>${escapeHTML(method.account_name)}</strong>
        </div>
      ` : ""}

      ${method.instructions ? `
        <p class="checkout-method-instructions">
          ${escapeHTML(method.instructions).replace(/\n/g, "<br>")}
        </p>
      ` : ""}
    </div>
  `;
}

// PRODUCTS

function renderProducts() {
  if (!productGrid) return;

  if (!products.length) {
    productGrid.innerHTML = `
      <div class="catalog-empty">
        <h3>No products available yet.</h3>
        <p>Check back soon for new digital skills.</p>
      </div>
    `;
    return;
  }

  productGrid.innerHTML = products.map(product => {
    const image = publicFile("product-images", product.card_image_path);
    const features = Array.isArray(product.features)
      ? product.features.slice(0, 4)
      : [];

    const version = product.version_label
      ? escapeHTML(product.version_label)
      : "";

    return `
      <article class="product-card dynamic-product-card">
        <div class="dynamic-product-image">
          ${
            image
              ? `<img src="${escapeHTML(image)}"
                   alt="${escapeHTML(product.name)}"
                   loading="lazy">`
              : `<div class="dynamic-product-placeholder">
                   <span>KT</span>
                   <small>${version}</small>
                 </div>`
          }

          ${version
            ? `<span class="dynamic-product-version">${version}</span>`
            : ""}

          ${
            product.is_featured
              ? `<span class="dynamic-featured">FEATURED</span>`
              : ""
          }
        </div>

        <div class="product-content">
          <div class="product-meta">
            ${version ? `<span class="version-tag">${version}</span>` : ""}
            <span class="digital-tag"><i></i> DIGITAL DOWNLOAD</span>
          </div>

          <h3>${escapeHTML(product.name)}</h3>

          <p class="product-description">
            ${escapeHTML(product.short_description || product.description || "")}
          </p>

          ${
            Array.isArray(product.supported_tools) &&
            product.supported_tools.length
              ? `<div class="supported-tools">
                  ${product.supported_tools.slice(0, 3).map(tool =>
                    `<span>${escapeHTML(tool)}</span>`
                  ).join("")}
                </div>`
              : ""
          }

          <div class="price-line">
            <strong>
              ${money(product.discount_price ?? product.price, product.currency)}
            </strong>

            ${
              product.discount_price != null
                ? `<span class="old-price">${money(product.price, product.currency)}</span>`
                : `<span>One-time payment</span>`
            }
          </div>

          ${
            features.length
              ? `<div class="feature-list">
                  ${features.map(feature =>
                    `<div><i>✓</i> ${escapeHTML(feature)}</div>`
                  ).join("")}
                </div>`
              : ""
          }

          <div class="card-actions">
            <button class="btn btn-primary buy-button"
              data-product-slug="${escapeHTML(product.slug)}">
              Buy now <span>↗</span>
            </button>

            <button class="btn btn-card-secondary detail-button"
              data-product-slug="${escapeHTML(product.slug)}">
              View details
            </button>

            ${
              samples.some(sample => sample.product_id === product.id)
                ? `<button class="btn btn-card-secondary samples-button"
                    data-product-slug="${escapeHTML(product.slug)}">
                    Watch samples
                  </button>`
                : ""
            }
          </div>
        </div>
      </article>
    `;
  }).join("");
}

// SAMPLES

function renderSampleCard(sample, product) {
  const video = sample.video_url ||
    publicFile("product-samples", sample.video_storage_path);

  const thumbnail = publicFile("product-samples", sample.thumbnail_path);

  return `
    <article class="sample-card" data-version="${sample.product_id}">
      <div class="sample-frame">
        <video
          controls
          playsinline
          preload="metadata"
          ${thumbnail ? `poster="${escapeHTML(thumbnail)}"` : ""}
        >
          <source src="${escapeHTML(video)}">
        </video>

        <div class="sample-fallback">
          <span class="sample-play">▶</span>
          <b>${escapeHTML(sample.title)}</b>
          <small>Video preview</small>
        </div>

        <span class="sample-version">
          ${escapeHTML(product?.version_label || "SKILL")}
        </span>
      </div>

      <div class="sample-caption">
        <b>${escapeHTML(sample.title)}</b>
        <span>${escapeHTML(product?.name || "")}</span>
      </div>
    </article>
  `;
}

function bindSampleVideos(root = document) {
  $$(".sample-card video", root).forEach(video => {
    if (video.dataset.bound === "true") return;
    video.dataset.bound = "true";

    const card = video.closest(".sample-card");
    const fallback = $(".sample-fallback", card);

    video.addEventListener("loadeddata", () => {
      fallback?.classList.add("is-hidden");
    });

    video.addEventListener("error", () => {
      fallback?.classList.remove("is-hidden");
    });

    video.addEventListener("play", () => {
      $$(".sample-card video").forEach(other => {
        if (other !== video) other.pause();
      });
    });

    if (video.readyState >= 2) {
      fallback?.classList.add("is-hidden");
    }
  });
}

function updateSampleCount() {
  if (!sampleTrack) return;

  const visible = $$(".sample-card", sampleTrack)
    .filter(card => !card.hidden).length;

  const count = $("#sample-count");

  if (count) {
    count.textContent =
      `${visible} sample ${visible === 1 ? "slot" : "slots"}`;
  }
}

function applySampleFilter(filter) {
  activeFilter = filter;

  $$("#sample-filter-tabs .filter-tab").forEach(tab => {
    const active = tab.dataset.sampleFilter === filter;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-pressed", String(active));
  });

  if (!sampleTrack) return;

  $$(".sample-card", sampleTrack).forEach(card => {
    const show = filter === "all" || card.dataset.version === filter;
    card.hidden = !show;

    if (!show) $("video", card)?.pause();
  });

  sampleTrack.scrollTo({ left: 0, behavior: "smooth" });
  updateSampleCount();
}

function renderSamples() {
  const filterTabs = $("#sample-filter-tabs");

  if (filterTabs) {
    filterTabs.innerHTML = `
      <button class="filter-tab active"
        data-sample-filter="all"
        aria-pressed="true">All</button>

      ${products.map(product => `
        <button class="filter-tab"
          data-sample-filter="${product.id}"
          aria-pressed="false">
          ${escapeHTML(product.version_label || product.name)}
        </button>
      `).join("")}
    `;
  }

  if (!sampleTrack) return;

  if (!samples.length) {
    sampleTrack.innerHTML = `
      <div class="catalog-empty">
        <p>Product samples will be added soon.</p>
      </div>
    `;
    updateSampleCount();
    return;
  }

  sampleTrack.innerHTML = samples.map(sample => {
    const product = products.find(item => item.id === sample.product_id);
    return renderSampleCard(sample, product);
  }).join("");

  bindSampleVideos(sampleTrack);
  applySampleFilter(activeFilter);
}

// CHECKOUT FORM

function renderCheckout(product) {
  return `
    <div class="checkout-panel">
      <p class="eyebrow">SECURE ORDER SUBMISSION</p>
      <h3>Checkout</h3>

      <p class="checkout-intro">
        Complete the form below. Your payment will be reviewed manually.
      </p>

      <form id="product-checkout-form" class="checkout-fields">
        <input type="hidden"
          name="product_slug"
          value="${escapeHTML(product.slug)}">

        <label for="checkout-email">Email address</label>
        <input
          id="checkout-email"
          type="email"
          name="email"
          placeholder="you@example.com"
          autocomplete="email"
          required>

        <div class="discord-connect-card">
          <div class="discord-connect-heading">
            <span class="discord-connect-icon">D</span>
            <div>
              <strong>Discord account</strong>
              <small>Connect your account for delivery.</small>
            </div>
          </div>

          <button
            type="button"
            id="discord-connect-button"
            class="discord-connect-button">
            ${discordLogo()} Sign in with Discord
          </button>

          <p id="discord-connect-status" class="discord-connect-status">
            Optional. Connect your Discord account before placing your order.
          </p>
        </div>

        <label>Choose payment method</label>

        <input
          type="hidden"
          id="payment-method"
          name="payment_method"
          value=""
          required>

        <div
          id="payment-method-options"
          class="filter-tabs payment-method-options"
          role="group"
          aria-label="Choose a payment method">
          <span>Loading payment methods...</span>
        </div>

        <div id="payment-instructions" class="payment-instructions">
          Select a payment method to view its QR code and payment details.
        </div>

        <label for="payment-reference">
          Payment reference number <span>(optional)</span>
        </label>
        <input
          id="payment-reference"
          type="text"
          name="payment_reference"
          placeholder="Enter your reference number">

        <label for="payment-receipt">Upload payment receipt</label>
        <input
          id="payment-receipt"
          type="file"
          name="receipt"
          accept=".jpg,.jpeg,.png,.webp,.pdf"
          required>

        <small class="checkout-footnote">
          JPG, PNG, WEBP, or PDF. Maximum file size: 5 MB.
        </small>

        <label class="checkout-policy">
          <input type="checkbox" name="accepted_terms" value="true" required>
          <span>
            I agree to the
            <a href="/policies/terms.html" target="_blank">Terms of Service</a>.
          </span>
        </label>

        <label class="checkout-policy">
          <input type="checkbox" name="accepted_privacy" value="true" required>
          <span>
            I have read and accept the
            <a href="/policies/privacy.html" target="_blank">Privacy Policy</a>.
          </span>
        </label>

        <p id="checkout-status" class="checkout-status" role="status"></p>

        <button
          class="btn btn-primary checkout-submit"
          id="checkout-submit"
          type="submit">
          Submit order <span>↗</span>
        </button>

        <p class="checkout-footnote">
          Uploading a receipt does not mean your payment is approved.
          Your order stays pending until an admin verifies it.
        </p>
      </form>
    </div>
  `;
}

function showOrderSuccess(orderReference) {
  const checkout = $(".checkout-panel", detailContent);
  if (!checkout) return;

  checkout.innerHTML = `
    <div class="checkout-success">
      <div class="checkout-success-icon">✓</div>

      <p class="eyebrow">ORDER SUBMITTED</p>
      <h3>Your order is in review.</h3>

      <p>
        We received your order details. Your payment has not been approved yet.
      </p>

      <div class="checkout-reference">
        <span>YOUR ORDER REFERENCE</span>
        <strong>${escapeHTML(orderReference)}</strong>
        <button type="button" class="copy-reference">
          Copy reference
        </button>
      </div>

      <p class="checkout-footnote">
        Keep this reference. You may need it when contacting support.
        Digital delivery happens only after payment approval.
      </p>
    </div>
  `;

  $(".copy-reference", checkout)?.addEventListener("click", () => {
    navigator.clipboard?.writeText(orderReference);
  });
}

async function submitOrder(form) {
  const status = $("#checkout-status", form);
  const submitButton = $("#checkout-submit", form);
  const file = $("#payment-receipt", form)?.files?.[0];

  if (!status || !submitButton) return;

  if (!file) {
    status.textContent = "Please upload your payment receipt.";
    return;
  }

  if (file.size > 5 * 1024 * 1024) {
    status.textContent = "Your receipt must be 5 MB or smaller.";
    return;
  }

  const allowedTypes = [
    "image/jpeg",
    "image/png",
    "image/webp",
    "application/pdf"
  ];

  if (!allowedTypes.includes(file.type)) {
    status.textContent = "Please upload a JPG, PNG, WEBP, or PDF file.";
    return;
  }

  if (!SUPABASE_URL || !SUPABASE_KEY) {
    status.textContent = "Store configuration is missing.";
    return;
  }

  const selectedMethod = paymentMethods.find(method =>
    String(method.id) === String($("#payment-method", form)?.value) &&
    method.enabled === true
  );

  if (!selectedMethod) {
    status.textContent = "Please choose an available payment method.";
    return;
  }

  submitButton.disabled = true;
  submitButton.textContent = "Submitting...";
  status.textContent = "Submitting your order. Please wait.";

  try {
    const formData = new FormData(form);

    const headers = {
      apikey: SUPABASE_KEY
    };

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

    if (!response.ok || !result.success) {
      throw new Error(
        result.error || result.message || "Unable to submit your order."
      );
    }

    showOrderSuccess(result.order_reference);
  } catch (error) {
    console.error("Order submission failed:", error);

    status.textContent =
      error.message || "Something went wrong. Please try again.";

    submitButton.disabled = false;
    submitButton.innerHTML = 'Submit order <span>↗</span>';
  }
}

// PRODUCT DETAILS

function renderProductDetails(product) {
  if (!detailSection || !detailContent) return;

  currentProduct = product;

  const image = publicFile("product-images", product.card_image_path);
  const features = Array.isArray(product.features) ? product.features : [];
  const requirements = Array.isArray(product.requirements) ? product.requirements : [];
  const instructions = Array.isArray(product.instructions) ? product.instructions : [];
  const tools = Array.isArray(product.supported_tools) ? product.supported_tools : [];

  detailContent.innerHTML = `
    <div class="detail-layout">
      <div class="detail-main">
        <div class="detail-image">
          ${
            image
              ? `<img src="${escapeHTML(image)}"
                   alt="${escapeHTML(product.name)}">`
              : `<div class="dynamic-product-placeholder"><span>KT</span></div>`
          }
        </div>

        <p class="eyebrow">KAPITAN TAMBAY / DIGITAL SKILL</p>

        <div class="detail-meta">
          ${product.version_label
            ? `<span class="version-tag">${escapeHTML(product.version_label)}</span>`
            : ""}
          <span class="digital-tag"><i></i> DIGITAL DOWNLOAD</span>
        </div>

        <h1>${escapeHTML(product.name)}</h1>

        <p class="detail-description">
          ${escapeHTML(
            product.full_description ||
            product.description ||
            product.short_description ||
            ""
          )}
        </p>

        <section class="detail-samples" id="detail-samples">
          <div class="detail-samples-heading">
            <div>
              <p class="eyebrow">PRODUCT PREVIEW</p>
              <h2>Watch it in action.</h2>
            </div>

            <div class="carousel-arrows">
              <button class="icon-button"
                type="button"
                id="detail-sample-prev"
                aria-label="Previous videos">←</button>

              <button class="icon-button"
                type="button"
                id="detail-sample-next"
                aria-label="Next videos">→</button>
            </div>
          </div>

          <div class="sample-track detail-sample-track"
            id="detail-sample-track">
            ${
              samples.filter(sample => sample.product_id === product.id)
                .map(sample => renderSampleCard(sample, product))
                .join("") ||
              `<p class="detail-no-samples">
                Samples for this product are coming soon.
              </p>`
            }
          </div>
        </section>

        ${tools.length ? `
          <h2>Supported AI tools</h2>
          <div class="supported-tools detail-tools">
            ${tools.map(tool => `<span>${escapeHTML(tool)}</span>`).join("")}
          </div>
        ` : ""}

        ${features.length ? `
          <h2>What this skill includes</h2>
          <div class="detail-feature-list">
            ${features.map(feature =>
              `<div><i>✓</i>${escapeHTML(feature)}</div>`
            ).join("")}
          </div>
        ` : ""}

        ${requirements.length ? `
          <h2>What you need</h2>
          <ul class="detail-list">
            ${requirements.map(item => `<li>${escapeHTML(item)}</li>`).join("")}
          </ul>
        ` : ""}

        ${instructions.length ? `
          <h2>How to use</h2>
          <ol class="detail-list">
            ${instructions.map(item => `<li>${escapeHTML(item)}</li>`).join("")}
          </ol>
        ` : ""}

        ${product.latest_file_version ? `
          <div class="detail-update">
            <b>Latest file: ${escapeHTML(product.latest_file_version)}</b>
            ${product.updated_label
              ? `<span>Updated ${escapeHTML(product.updated_label)}</span>`
              : ""}
          </div>
        ` : ""}
      </div>

      <aside class="detail-purchase">
        <span class="digital-tag"><i></i> DIGITAL PRODUCT</span>

        <h2>${escapeHTML(product.name)}</h2>

        <div class="detail-price">
          ${money(product.discount_price ?? product.price, product.currency)}
        </div>

        ${
          product.discount_price != null
            ? `<p class="detail-old-price">
                ${money(product.price, product.currency)}
              </p>`
            : ""
        }

        ${product.discount_label
          ? `<p class="detail-discount">${escapeHTML(product.discount_label)}</p>`
          : ""}

        <button
          type="button"
          class="btn btn-primary detail-buy-button"
          id="detail-buy-now">
          Buy now <span>↗</span>
        </button>

        <p class="purchase-delivery-copy">
          No account needed. Pay using an available payment method,
          upload your receipt, and receive your download link
          after payment confirmation.
        </p>

        <div class="purchase-discord">
          <p><strong>Have a Discord account?</strong></p>

          <button
            type="button"
            id="purchase-discord-connect-button"
            class="purchase-discord-button">
            ${discordLogo()} Continue with Discord
          </button>

          <p id="purchase-discord-status" class="purchase-discord-status">
            Connect your Discord account.
          </p>
        </div>

        <div class="purchase-includes">
          <div>
            <span class="purchase-includes-icon">↓</span>
            <p>A ZIP file you download from your account</p>
          </div>

          ${
            product.latest_file_version
              ? `<div>
                  <span class="purchase-includes-icon">↻</span>
                  <p>
                    Latest file: ${escapeHTML(product.latest_file_version)}
                    ${product.updated_label
                      ? ` · updated ${escapeHTML(product.updated_label)}`
                      : ""}
                  </p>
                </div>`
              : ""
          }

          <div>
            <span class="purchase-includes-icon">✓</span>
            <p>Tied to your Discord account</p>
          </div>
        </div>

        <p class="purchase-support">
          Questions? Message us on Messenger or our Facebook page.
        </p>

        <div id="purchase-checkout" hidden>
          ${renderCheckout(product)}
        </div>
      </aside>
    </div>
  `;

  bindSampleVideos(detailContent);
  renderDiscordConnectionState();

  // PAYMENT METHOD BUTTONS

  $("#payment-method-options")?.addEventListener("click", event => {
    const option = event.target.closest("[data-payment-method-id]");
    if (!option) return;

    const selectedId = option.dataset.paymentMethodId;
    const hiddenInput = $("#payment-method");

    if (!hiddenInput) return;

    hiddenInput.value = selectedId;

    $$("#payment-method-options [data-payment-method-id]").forEach(button => {
      const selected = button.dataset.paymentMethodId === selectedId;

      button.classList.toggle("active", selected);
      button.setAttribute("aria-pressed", String(selected));
    });

    updatePaymentInstructions(selectedId);
  });

  const detailSampleTrack = $("#detail-sample-track");

  $("#detail-sample-prev")?.addEventListener("click", () => {
    detailSampleTrack?.scrollBy({ left: -220, behavior: "smooth" });
  });

  $("#detail-sample-next")?.addEventListener("click", () => {
    detailSampleTrack?.scrollBy({ left: 220, behavior: "smooth" });
  });

  $("#purchase-discord-connect-button")?.addEventListener("click", event => {
    startDiscordSignIn(
      event.currentTarget,
      $("#purchase-discord-status")
    );
  });

  $("#detail-buy-now")?.addEventListener("click", () => {
    const checkout = $("#purchase-checkout");
    if (!checkout) return;

    checkout.hidden = false;

    renderDiscordConnectionState();
    renderPaymentMethodOptions();

    $("#discord-connect-button")?.addEventListener("click", event => {
      startDiscordSignIn(
        event.currentTarget,
        $("#discord-connect-status")
      );
    });

    $("#product-checkout-form")?.addEventListener("submit", event => {
      event.preventDefault();
      submitOrder(event.currentTarget);
    });

    $("#detail-buy-now").textContent = "Checkout form opened";

    checkout.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });

    $("#checkout-email")?.focus({ preventScroll: true });
  });

  detailSection.hidden = false;

  $$("main > section").forEach(section => {
    if (section !== detailSection) section.hidden = true;
  });

  window.scrollTo({ top: 0, behavior: "smooth" });
}

function openProduct(product) {
  if (!product) return;

  history.pushState(
    null,
    "",
    `#product/${encodeURIComponent(product.slug)}`
  );

  renderProductDetails(product);
}

function closeProductDetails() {
  if (detailSection) detailSection.hidden = true;

  $$("main > section").forEach(section => {
    section.hidden = false;
  });

  currentProduct = null;

  history.pushState(
    null,
    "",
    `${location.pathname}${location.search}#products`
  );

  $("#products")?.scrollIntoView({ behavior: "smooth" });
}

// LOAD STORE

async function loadStorefront() {
  if (!productGrid) {
    console.error("Storefront error: #product-grid was not found.");
    return;
  }

  if (!SUPABASE_URL || !SUPABASE_KEY) {
    productGrid.innerHTML = `
      <div class="catalog-error">
        Store configuration is missing. Check your environment variables.
      </div>
    `;
    return;
  }

  try {
    const [productRows, sampleRows, settingsRows] = await Promise.all([
      api("products?select=*&is_active=eq.true&order=display_order.asc"),
      api("product_samples?select=*&is_active=eq.true&order=display_order.asc"),
      api("site_settings?select=value&key=eq.payment_methods")
    ]);

    products = productRows;

    samples = sampleRows.filter(sample =>
      products.some(product => product.id === sample.product_id)
    );

    paymentMethods = Array.isArray(settingsRows?.[0]?.value)
      ? settingsRows[0].value
      : [];

    renderProducts();
    renderSamples();

    const prices = products
      .map(product => Number(product.discount_price ?? product.price))
      .filter(Number.isFinite);

    if (products.length && prices.length) {
      const productCount = $("#stat-products");
      const startingPrice = $("#stat-starting-price");
      const heroStats = $("#hero-database-stats");

      if (productCount) productCount.textContent = products.length;

      if (startingPrice) {
        startingPrice.textContent = money(
          Math.min(...prices),
          products[0].currency || "PHP"
        );
      }

      if (heroStats) heroStats.hidden = false;
    }

    const slug = location.hash.startsWith("#product/")
      ? decodeURIComponent(location.hash.slice("#product/".length))
      : null;

    if (slug) {
      const product = products.find(item => item.slug === slug);
      if (product) renderProductDetails(product);
    }
  } catch (error) {
    console.error("Storefront loading failed:", error);

    productGrid.innerHTML = `
      <div class="catalog-error">
        Unable to load products. Please refresh the page.
      </div>
    `;
  }
}

// EVENT LISTENERS

// NAVIGATION MENU

const navMenuToggle = $("#nav-menu-toggle");
const siteNavigation = $("#site-navigation");

navMenuToggle?.addEventListener("click", () => {
  const isOpen = siteNavigation?.classList.toggle("is-open") || false;

  navMenuToggle.setAttribute("aria-expanded", String(isOpen));
  navMenuToggle.setAttribute(
    "aria-label",
    isOpen ? "Close navigation" : "Open navigation"
  );
});

siteNavigation?.querySelectorAll("a").forEach(link => {
  link.addEventListener("click", () => {
    siteNavigation.classList.remove("is-open");
    navMenuToggle?.setAttribute("aria-expanded", "false");
    navMenuToggle?.setAttribute("aria-label", "Open navigation");
  });
});

// NAVIGATION DISCORD BUTTON

$("#nav-discord-connect")?.addEventListener("click", event => {
  const button = event.currentTarget;

  if (getDiscordIdentity()) return;

  startDiscordSignIn(button, null);
});

// PRODUCT BUTTONS

productGrid?.addEventListener("click", event => {
  const buyButton = event.target.closest(".buy-button");
  const detailButton = event.target.closest(".detail-button");
  const samplesButton = event.target.closest(".samples-button");

  if (buyButton || detailButton) {
    const slug = (buyButton || detailButton).dataset.productSlug;
    const product = products.find(item => item.slug === slug);

    if (product) openProduct(product);
  }

  if (samplesButton) {
    $("#samples")?.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
  }
});

$("#sample-filter-tabs")?.addEventListener("click", event => {
  const button = event.target.closest("[data-sample-filter]");
  if (button) applySampleFilter(button.dataset.sampleFilter);
});

$$(".sample-button").forEach(button => {
  button.addEventListener("click", () => {
    applySampleFilter(button.dataset.filter);
    $("#samples")?.scrollIntoView({ behavior: "smooth" });
  });
});

function scrollSamples(direction) {
  if (!sampleTrack) return;

  const first = $$(".sample-card", sampleTrack)
    .find(card => !card.hidden);

  if (!first) return;

  sampleTrack.scrollBy({
    left: direction * (first.getBoundingClientRect().width + 18),
    behavior: "smooth"
  });
}

$("#sample-prev")?.addEventListener("click", () => scrollSamples(-1));
$("#sample-next")?.addEventListener("click", () => scrollSamples(1));

$("#detail-back")?.addEventListener("click", closeProductDetails);

window.addEventListener("popstate", () => {
  const slug = location.hash.startsWith("#product/")
    ? decodeURIComponent(location.hash.slice("#product/".length))
    : null;

  if (!slug) {
    if (detailSection) detailSection.hidden = true;
    currentProduct = null;

    $$("main > section").forEach(section => {
      section.hidden = false;
    });

    return;
  }

  const product = products.find(item => item.slug === slug);
  if (product) renderProductDetails(product);
});

// API HEALTH INDICATOR

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL;

if (apiBaseUrl) {
  fetch(new URL("/api/health", apiBaseUrl))
    .then(response => response.ok ? response.json() : null)
    .then(data => {
      document.documentElement.dataset.api =
        data?.status === "ok" ? "online" : "offline";
    })
    .catch(() => {
      document.documentElement.dataset.api = "offline";
    });
} else {
  delete document.documentElement.dataset.api;
}

// FOOTER YEAR

const year = $("#year");

if (year) {
  year.textContent = new Date().getFullYear();
}

// INITIALIZE

initializeDiscordAuth()
  .catch(error => {
    console.error("Discord initialization failed:", error);
  })
  .finally(() => {
    loadStorefront();
  });
