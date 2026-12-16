
import "./styles.css";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

const productGrid = $("#product-grid");
const sampleTrack = $("#sample-track");
const checkoutDialog = $("#checkout-dialog");
const detailSection = $("#product-detail");
const detailContent = $("#product-detail-content");

let products = [];
let samples = [];
let activeFilter = "all";
let currentProduct = null;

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

function renderProducts() {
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

          ${version ? `<span class="dynamic-product-version">${version}</span>` : ""}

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
            <strong>${money(product.discount_price ?? product.price, product.currency)}</strong>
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
              data-product-id="${product.id}">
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

function renderSampleCard(sample, product) {
  const video = sample.video_url ||
    publicFile("product-samples", sample.video_storage_path);

  const thumbnail = publicFile(
    "product-samples",
    sample.thumbnail_path
  );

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

function renderSamples() {
  const filterTabs = $("#sample-filter-tabs");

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
    const product = products.find(
      item => item.id === sample.product_id
    );

    return renderSampleCard(sample, product);
  }).join("");

  bindSampleVideos(sampleTrack);
  applySampleFilter(activeFilter);
}

function bindSampleVideos(root = document) {
  $$(".sample-card video", root).forEach(video => {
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
  const visible = $$(".sample-card", sampleTrack)
    .filter(card => !card.hidden).length;

  const count = $("#sample-count");

  if (count) {
    count.textContent = `${visible} sample ${visible === 1 ? "slot" : "slots"}`;
  }
}

function applySampleFilter(filter) {
  activeFilter = filter;

  $$(".filter-tab").forEach(tab => {
    const active = tab.dataset.sampleFilter === filter;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-pressed", String(active));
  });

  $$(".sample-card", sampleTrack).forEach(card => {
    const show = filter === "all" || card.dataset.version === filter;
    card.hidden = !show;

    if (!show) $("video", card)?.pause();
  });

  sampleTrack.scrollTo({ left: 0, behavior: "smooth" });
  updateSampleCount();
}

function renderProductDetails(product) {
  currentProduct = product;

  const image = publicFile("product-images", product.card_image_path);

  const features = Array.isArray(product.features)
    ? product.features
    : [];

  const requirements = Array.isArray(product.requirements)
    ? product.requirements
    : [];

  const instructions = Array.isArray(product.instructions)
    ? product.instructions
    : [];

  const tools = Array.isArray(product.supported_tools)
    ? product.supported_tools
    : [];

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
          ${escapeHTML(product.full_description || product.description || product.short_description || "")}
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
            ${features.map(feature => `
              <div><i>✓</i>${escapeHTML(feature)}</div>
            `).join("")}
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
            ${product.updated_label ? `<span>Updated ${escapeHTML(product.updated_label)}</span>` : ""}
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
            ? `<p class="detail-old-price">${money(product.price, product.currency)}</p>`
            : ""
        }

        ${product.discount_label
          ? `<p class="detail-discount">${escapeHTML(product.discount_label)}</p>`
          : ""
        }

        <button class="btn btn-primary detail-buy-button" type="button">
          Buy now <span>↗</span>
        </button>

        <p class="detail-delivery">
          ${escapeHTML(product.delivery_note || "Digital download delivered after payment verification.")}
        </p>
      </aside>
    </div>
  `;

    const detailSampleTrack = $("#detail-sample-track");

  if (detailSampleTrack) {
    bindSampleVideos(detailContent);

    $("#detail-sample-prev")?.addEventListener("click", () => {
      detailSampleTrack.scrollBy({
        left: -220,
        behavior: "smooth"
      });
    });

    $("#detail-sample-next")?.addEventListener("click", () => {
      detailSampleTrack.scrollBy({
        left: 220,
        behavior: "smooth"
      });
    });
  }

  detailSection.hidden = false;

  $$("main > section").forEach(section => {
    if (section !== detailSection) section.hidden = true;
  });

  window.scrollTo({ top: 0, behavior: "smooth" });

  $(".detail-buy-button", detailContent)
    ?.addEventListener("click", () => openCheckout(product));
}

function closeProductDetails() {
  detailSection.hidden = true;

  $$("#main > section, main > section").forEach(section => {
    if (section !== detailSection) {
      section.hidden = false;
    }
  });

  currentProduct = null;

  history.replaceState(
    null,
    "",
    `${location.pathname}${location.search}#products`
  );

  $("#products")?.scrollIntoView({ behavior: "smooth" });
}


function openCheckout(product) {
  if (!product || !checkoutDialog) return;

  $("#checkout-title").textContent = product.name;
  $("#checkout-price").textContent =
    money(product.discount_price ?? product.price, product.currency);

  $("#checkout-description").textContent =
    product.short_description || product.description || "";

  checkoutDialog.showModal();
}

async function loadStorefront() {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    productGrid.innerHTML = `
      <div class="catalog-error">
        Store configuration is missing. Check your environment variables.
      </div>
    `;
    return;
  }

  try {
    const [productRows, sampleRows] = await Promise.all([
      api("products?select=*&is_active=eq.true&order=display_order.asc"),
      api("product_samples?select=*&is_active=eq.true&order=display_order.asc")
    ]);

    products = productRows;
    samples = sampleRows.filter(sample =>
      products.some(product => product.id === sample.product_id)
    );

    renderProducts();
    renderSamples();

    const prices = products
      .map(p => Number(p.discount_price ?? p.price))
      .filter(Number.isFinite);

    if (products.length && prices.length) {
      $("#stat-products").textContent = products.length;
      $("#stat-starting-price").textContent =
        money(Math.min(...prices), products[0].currency || "PHP");

      $("#hero-database-stats").hidden = false;
    }

    const slug = location.hash.startsWith("#product/")
      ? decodeURIComponent(location.hash.slice("#product/".length))
      : null;

    if (slug) {
      const product = products.find(p => p.slug === slug);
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

// Product card actions
productGrid.addEventListener("click", event => {
  const buyButton = event.target.closest(".buy-button");
  const detailButton = event.target.closest(".detail-button");

  if (buyButton) {
    const product = products.find(p => p.id === buyButton.dataset.productId);
    if (product) openCheckout(product);
  }

  if (detailButton) {
    const product = products.find(
      p => p.slug === detailButton.dataset.productSlug
    );

    if (product) {
      history.pushState(null, "", `#product/${encodeURIComponent(product.slug)}`);
      renderProductDetails(product);
    }
  }

  const samplesButton = event.target.closest(".samples-button");

if (samplesButton) {
  $("#samples")?.scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
}
});

// Sample filters
$("#sample-filter-tabs").addEventListener("click", event => {
  const button = event.target.closest("[data-sample-filter]");
  if (button) applySampleFilter(button.dataset.sampleFilter);
});



$$(".sample-button").forEach(button => {
  button.addEventListener("click", () => {
    applySampleFilter(button.dataset.filter);
    $("#samples")?.scrollIntoView({ behavior: "smooth" });
  });
});

// Sample carousel controls
function scrollSamples(direction) {
  const first = $$(".sample-card", sampleTrack)
    .find(card => !card.hidden);

  if (!first) return;

  const gap = 18;
  sampleTrack.scrollBy({
    left: direction * (first.getBoundingClientRect().width + gap),
    behavior: "smooth"
  });
}

$("#sample-prev")?.addEventListener("click", () => scrollSamples(-1));
$("#sample-next")?.addEventListener("click", () => scrollSamples(1));

// Detail page navigation
$("#detail-back")?.addEventListener("click", closeProductDetails);

window.addEventListener("popstate", () => {
  const slug = location.hash.startsWith("#product/")
    ? decodeURIComponent(location.hash.slice("#product/".length))
    : null;

  if (!slug) {
    closeProductDetails();
    return;
  }

  const product = products.find(p => p.slug === slug);
  if (product) renderProductDetails(product);
});

// Checkout dialog
$("#close-checkout")?.addEventListener("click", () => checkoutDialog?.close());
$("#dialog-done")?.addEventListener("click", () => checkoutDialog?.close());

checkoutDialog?.addEventListener("click", event => {
  if (event.target === checkoutDialog) checkoutDialog.close();
});

// Existing API health indicator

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


// Footer year
const year = $("#year");
if (year) year.textContent = new Date().getFullYear();

loadStorefront();
