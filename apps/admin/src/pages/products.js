
import {
  cardsSkeleton,
  confirmAction,
  rowsSkeleton,
  toast,
} from "../components/feedback.js";
import {
  getProducts,
  saveProduct,
  deleteProduct,
  uploadProductImage,
  getStoragePublicUrl,
  getProductSamples,
  saveProductSample,
  deleteProductSample,
  uploadSampleFile,
  uploadProductDownload,
} from "../services/products.service.js";

const IMAGE_BUCKET = "product-images";
const SAMPLE_BUCKET = "product-samples";

let products = [];
let activeFilter = "all";
let searchQuery = "";
let sortMode = "display_order";

const money = (amount, currency = "PHP") =>
  new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: currency || "PHP",
    maximumFractionDigits: 0,
  }).format(Number(amount || 0));

const escapeHTML = (value = "") =>
  String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;",
  })[char]);

const listValue = (value) =>
  Array.isArray(value) ? value.join("\n") : "";

const slugify = (value) =>
  String(value || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const imageUrl = (path) =>
  path ? getStoragePublicUrl(IMAGE_BUCKET, path) : "";

function productImage(product) {
  const url = imageUrl(product.card_image_path);

  return url
    ? `<img src="${escapeHTML(url)}" alt="${escapeHTML(product.name)}" loading="lazy">`
    : `<div class="product-image-placeholder"><span>KT</span><small>NO IMAGE</small></div>`;
}

function productStatus(product) {
  return product.is_active
    ? `<span class="product-status is-live"><i></i> Published</span>`
    : `<span class="product-status is-draft"><i></i> Draft</span>`;
}

function filteredProducts() {
  let result = [...products];

  if (activeFilter === "published") {
    result = result.filter((product) => product.is_active);
  } else if (activeFilter === "drafts") {
    result = result.filter((product) => !product.is_active);
  } else if (activeFilter === "featured") {
    result = result.filter((product) => product.is_featured);
  }

  if (searchQuery) {
    const query = searchQuery.toLowerCase();

    result = result.filter((product) =>
      [
        product.name,
        product.version_label,
        product.slug,
        product.short_description,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(query)
    );
  }

  result.sort((a, b) => {
    if (sortMode === "name") {
      return String(a.name).localeCompare(String(b.name));
    }

    if (sortMode === "price-low") {
      return Number(a.price || 0) - Number(b.price || 0);
    }

    if (sortMode === "price-high") {
      return Number(b.price || 0) - Number(a.price || 0);
    }

    return Number(a.display_order || 0) - Number(b.display_order || 0);
  });

  return result;
}

function renderStats() {
  const published = products.filter((item) => item.is_active).length;
  const drafts = products.length - published;
  const featured = products.filter((item) => item.is_featured).length;

  return `
    <div class="product-stats">
      <article class="product-stat">
        <div class="product-stat-top">
          <span>ALL PRODUCTS</span>
          <span class="product-stat-icon">▦</span>
        </div>
        <strong>${products.length}</strong>
        <small>Products in your catalog</small>
      </article>

      <article class="product-stat">
        <div class="product-stat-top">
          <span>PUBLISHED</span>
          <span class="product-stat-icon is-green">↗</span>
        </div>
        <strong>${published}</strong>
        <small>Visible in your storefront</small>
      </article>

      <article class="product-stat">
        <div class="product-stat-top">
          <span>DRAFTS</span>
          <span class="product-stat-icon">◷</span>
        </div>
        <strong>${drafts}</strong>
        <small>Hidden from customers</small>
      </article>

      <article class="product-stat">
        <div class="product-stat-top">
          <span>FEATURED</span>
          <span class="product-stat-icon is-orange">★</span>
        </div>
        <strong>${featured}</strong>
        <small>Highlighted products</small>
      </article>
    </div>
  `;
}

function renderProductCard(product) {
  const price = money(product.discount_price || product.price, product.currency);
  const hasDiscount =
    product.discount_price &&
    Number(product.discount_price) < Number(product.price);

  return `
    <article class="catalog-card" data-product-id="${product.id}">
      <div class="catalog-card-image">
        ${productImage(product)}

        <div class="catalog-image-badges">
          ${product.is_featured ? `<span class="catalog-featured">★ FEATURED</span>` : ""}
          ${productStatus(product)}
        </div>

        <button
          class="catalog-image-edit"
          type="button"
          data-edit-product="${product.id}"
          aria-label="Edit product"
          title="Edit product"
        >✎</button>
      </div>

      <div class="catalog-card-content">
        <div class="catalog-card-heading">
          <div>
            <p class="catalog-version">${escapeHTML(product.version_label || "DIGITAL PRODUCT")}</p>
            <h3>${escapeHTML(product.name)}</h3>
          </div>
          <span class="catalog-order">#${Number(product.display_order || 0)}</span>
        </div>

        <p class="catalog-description">
          ${escapeHTML(product.short_description || product.description || "No short description added yet.")}
        </p>

        <div class="catalog-card-bottom">
          <div class="catalog-price">
            ${hasDiscount ? `<del>${money(product.price, product.currency)}</del>` : ""}
            <strong>${price}</strong>
          </div>

          <div class="catalog-actions">
            <button type="button" class="catalog-action" data-edit-product="${product.id}">
              Edit
            </button>
            <button type="button" class="catalog-action" data-manage-samples="${product.id}">
              Samples
            </button>
            <button
              type="button"
              class="catalog-action catalog-action-more"
              data-product-menu="${product.id}"
              aria-label="More product actions"
              title="More actions"
            >•••</button>
          </div>
        </div>
      </div>
    </article>
  `;
}

function renderCatalog() {
  const visible = filteredProducts();
  const grid = document.querySelector("#catalog-grid");
  const count = document.querySelector("#catalog-result-count");

  if (!grid) return;

  if (count) {
    count.textContent = `${visible.length} ${visible.length === 1 ? "product" : "products"}`;
  }

  if (!visible.length) {
    grid.innerHTML = `
      <div class="catalog-empty">
        <div class="catalog-empty-icon">⌕</div>
        <h3>No products found</h3>
        <p>Try another search or change your filters.</p>
        <button class="product-button product-button-secondary" type="button" data-clear-filters>
          Clear filters
        </button>
      </div>
    `;
    return;
  }

  grid.innerHTML = visible.map(renderProductCard).join("");
}

function renderPage(container) {
  container.innerHTML = `
    <div class="products-workspace">
      <header class="products-page-heading">
        <div>
          <p class="dashboard-eyebrow">STORE CONTROL / CATALOG</p>
          <h1>Products</h1>
          <p>Build, organize, and publish the products in your storefront.</p>
        </div>

        <button class="product-button product-button-primary" type="button" id="add-product">
          <span>＋</span> Add product
        </button>
      </header>


      ${renderStats()}

      <section class="catalog-panel">
        <div class="catalog-panel-heading">
          <div>
            <p class="panel-kicker">YOUR INVENTORY</p>
            <h2>Product catalog</h2>
            <p>Manage product details, pricing, images, and visibility.</p>
          </div>

          <span class="catalog-total" id="catalog-result-count">
            ${products.length} products
          </span>
        </div>

        <div class="catalog-toolbar">
          <label class="catalog-search">
            <span>⌕</span>
            <input id="catalog-search" type="search" placeholder="Search products..." autocomplete="off">
            <kbd>SEARCH</kbd>
          </label>

          <select id="catalog-sort" aria-label="Sort products">
            <option value="display_order">Default order</option>
            <option value="name">Name A–Z</option>
            <option value="price-low">Price: Low to high</option>
            <option value="price-high">Price: High to low</option>
          </select>
        </div>

        <div class="catalog-filters" role="group" aria-label="Filter products">
          <button type="button" class="catalog-filter active" data-filter="all">All products</button>
          <button type="button" class="catalog-filter" data-filter="published">Published</button>
          <button type="button" class="catalog-filter" data-filter="drafts">Drafts</button>
          <button type="button" class="catalog-filter" data-filter="featured">Featured</button>
        </div>

        <div id="catalog-grid" class="catalog-grid">
          ${cardsSkeleton("Loading catalog")}
        </div>
      </section>

      <footer class="products-page-footer">
        <span><i></i> Product data is synced with Supabase</span>
        <span>KAPITAN TAMBAY / ADMIN</span>
      </footer>
    </div>

    <div id="product-modal-root"></div>
  `;

  bindPageEvents(container);
  renderCatalog();
}

function showNotice(message, isError = false) {
  toast(message, isError ? "error" : "success");
}

function bindPageEvents(container) {
  container.querySelector("#add-product").addEventListener("click", () => {
    openProductEditor();
  });

  container.querySelector("#catalog-search").addEventListener("input", (event) => {
    searchQuery = event.target.value.trim();
    renderCatalog();
  });

  container.querySelector("#catalog-sort").addEventListener("change", (event) => {
    sortMode = event.target.value;
    renderCatalog();
  });

  container.querySelectorAll("[data-filter]").forEach((button) => {
    button.addEventListener("click", () => {
      activeFilter = button.dataset.filter;

      container.querySelectorAll("[data-filter]").forEach((item) => {
        item.classList.toggle("active", item === button);
      });

      renderCatalog();
    });
  });

  container.querySelector("#catalog-grid").addEventListener("click", async (event) => {
    const editButton = event.target.closest("[data-edit-product]");
    const samplesButton = event.target.closest("[data-manage-samples]");
    const menuButton = event.target.closest("[data-product-menu]");
    const clearButton = event.target.closest("[data-clear-filters]");

    if (editButton) {
      const product = products.find((item) => item.id === editButton.dataset.editProduct);
      if (product) openProductEditor(product);
      return;
    }

    if (samplesButton) {
      const product = products.find((item) => item.id === samplesButton.dataset.manageSamples);
      if (product) openSamplesManager(product);
      return;
    }

    if (menuButton) {
      const product = products.find((item) => item.id === menuButton.dataset.productMenu);
      if (product) openProductActions(product);
      return;
    }

    if (clearButton) {
      searchQuery = "";
      activeFilter = "all";
      container.querySelector("#catalog-search").value = "";
      container.querySelectorAll("[data-filter]").forEach((button) => {
        button.classList.toggle("active", button.dataset.filter === "all");
      });
      renderCatalog();
    }
  });
}

function openProductActions(product) {
  const root = document.querySelector("#product-modal-root");

  root.innerHTML = `
    <div class="product-modal-backdrop" id="product-actions-backdrop">
      <section class="product-actions-modal" role="dialog" aria-modal="true" aria-labelledby="product-actions-title">
        <div class="product-modal-heading">
          <div>
            <p class="panel-kicker">PRODUCT ACTIONS</p>
            <h2 id="product-actions-title">${escapeHTML(product.name)}</h2>
          </div>
          <button class="product-modal-close" type="button" data-close-modal>×</button>
        </div>

        <div class="product-action-list">
          <button type="button" data-toggle-publish>
            <span>${product.is_active ? "◌" : "●"}</span>
            <span>
              <strong>${product.is_active ? "Unpublish product" : "Publish product"}</strong>
              <small>${product.is_active ? "Hide it from your storefront." : "Make it visible to customers."}</small>
            </span>
          </button>

          <button type="button" data-toggle-featured>
            <span>★</span>
            <span>
              <strong>${product.is_featured ? "Remove from featured" : "Mark as featured"}</strong>
              <small>Control whether it is highlighted in your store.</small>
            </span>
          </button>

          <button type="button" class="is-danger" data-delete-product>
            <span>⌫</span>
            <span>
              <strong>Delete product</strong>
              <small>Permanently remove this product record.</small>
            </span>
          </button>
        </div>
      </section>
    </div>
  `;

  const close = () => { root.innerHTML = ""; };

  root.querySelectorAll("[data-close-modal]").forEach((button) => {
    button.addEventListener("click", close);
  });

  root.querySelector("#product-actions-backdrop").addEventListener("click", (event) => {
    if (event.target.id === "product-actions-backdrop") close();
  });

  root.querySelector("[data-toggle-publish]").addEventListener("click", async () => {
    await updateProduct(product, { is_active: !product.is_active }, close);
  });

  root.querySelector("[data-toggle-featured]").addEventListener("click", async () => {
    await updateProduct(product, { is_featured: !product.is_featured }, close);
  });

  root.querySelector("[data-delete-product]").addEventListener("click", async () => {
    const confirmed = await confirmAction({
      title: `Delete ${product.name}?`,
      message: "This cannot be undone.",
      confirmLabel: "Delete product",
      danger: true,
    });
    if (!confirmed) return;

    try {
      await deleteProduct(product.id);
      products = products.filter((item) => item.id !== product.id);
      close();
      refreshCatalog();
      showNotice("Product deleted.");
    } catch (error) {
      showNotice(error.message || "Unable to delete product.", true);
    }
  });
}

async function updateProduct(product, changes, onSuccess = () => {}) {
  try {
    await saveProduct(changes, product.id);
    Object.assign(product, changes);
    onSuccess();
    refreshCatalog();
    showNotice("Product updated.");
  } catch (error) {
    showNotice(error.message || "Unable to update product.", true);
  }
}

function refreshCatalog() {
  const workspace = document.querySelector(".products-workspace");
  if (!workspace) return;

  const oldStats = workspace.querySelector(".product-stats");
  if (oldStats) oldStats.outerHTML = renderStats();

  renderCatalog();
}

function openProductEditor(product = null) {
  const root = document.querySelector("#product-modal-root");
  const editing = Boolean(product);

  const value = (key, fallback = "") =>
    escapeHTML(product?.[key] ?? fallback);

  root.innerHTML = `
    <div class="product-modal-backdrop" id="product-editor-backdrop">
      <section class="product-editor-modal" role="dialog" aria-modal="true" aria-labelledby="product-editor-title">
        <header class="product-editor-header">
          <div>
            <p class="panel-kicker">${editing ? "EDIT CATALOG ITEM" : "NEW CATALOG ITEM"}</p>
            <h2 id="product-editor-title">${editing ? "Edit product" : "Create product"}</h2>
            <p>Set up the details customers will see in your store.</p>
          </div>
          <button type="button" class="product-modal-close" data-close-editor aria-label="Close">×</button>
        </header>

        <form id="product-editor-form">
          <section class="editor-section">
            <div class="editor-section-heading">
              <span>01</span>
              <div><h3>Product identity</h3><p>Name, version, and storefront image.</p></div>
            </div>

            <div class="editor-fields">
              <label class="editor-field editor-span-2">
                <span>Product name <b>*</b></span>
                <input name="name" required maxlength="100" value="${value("name")}" placeholder="e.g. Kapitan Stickman Skill">
              </label>

              <label class="editor-field">
                <span>Version label</span>
                <input name="version_label" value="${value("version_label")}" placeholder="e.g. VERSION 1.0">
              </label>

              <label class="editor-field">
                <span>Latest file version</span>
                <input name="latest_file_version" value="${value("latest_file_version")}" placeholder="e.g. 1.0.2">
              </label>

              <label class="editor-field editor-span-2">
                <span>Short description</span>
                <textarea name="short_description" rows="3" maxlength="240" placeholder="A short description shown on product cards.">${value("short_description", product?.description || "")}</textarea>
              </label>

              <label class="editor-field editor-span-2">
                <span>Product card image</span>
                <input type="file" name="card_image" accept="image/png,image/jpeg,image/webp,image/avif">
                <small>Use a clear landscape or square image. Maximum 10MB.</small>
              </label>
            </div>
          </section>

          <section class="editor-section">
            <div class="editor-section-heading">
              <span>02</span>
              <div><h3>Pricing and delivery</h3><p>Set your price and fulfillment details.</p></div>
            </div>

            <div class="editor-fields editor-fields-three">
              <label class="editor-field">
                <span>Currency</span>
                <select name="currency">
                  <option value="PHP" ${value("currency", "PHP") === "PHP" ? "selected" : ""}>PHP — Peso</option>
                  <option value="USD" ${value("currency") === "USD" ? "selected" : ""}>USD — Dollar</option>
                </select>
              </label>

              <label class="editor-field">
                <span>Regular price <b>*</b></span>
                <input name="price" type="number" min="0" step="0.01" required value="${value("price", "0")}">
              </label>

              <label class="editor-field">
                <span>Discount price</span>
                <input name="discount_price" type="number" min="0" step="0.01" value="${value("discount_price")}" placeholder="Optional">
              </label>

              <label class="editor-field editor-span-3">
                <span>Discount label</span>
                <input name="discount_label" value="${value("discount_label")}" placeholder="e.g. LAUNCH OFFER">
              </label>

              <label class="editor-field editor-span-3">
                <span>Delivery note</span>
                <input name="delivery_note" value="${value("delivery_note")}" placeholder="e.g. Delivered after payment verification">
              </label>

              
                <div class="editor-field editor-span-3">
                <span>Product download file</span>

                <label
                    class="product-file-dropzone"
                    id="product-file-dropzone"
                    for="product-file-input"
                >
                    <input
                    id="product-file-input"
                    name="product_file"
                    type="file"
                    accept=".zip,application/zip,application/x-zip-compressed"
                    >

                    <span class="product-file-icon">↑</span>

                    <strong>Drag your ZIP file here</strong>
                    <small>Or click to browse your computer</small>

                    <span class="product-file-name" id="product-file-name">
                    ${product?.zip_storage_path
                        ? escapeHTML(product.zip_storage_path)
                        : "No product file selected"}
                    </span>
                </label>

                <button
                    type="button"
                    class="product-file-remove"
                    id="remove-product-file"
                    ${product?.zip_storage_path ? "" : "hidden"}
                >
                    Remove product file
                </button>

                <small>
                    ZIP files only. Maximum size: 100MB.
                    Your file is uploaded to private Supabase Storage.
                </small>
                </div>


              <label class="editor-field editor-span-3">
                <span>Discord role ID</span>
                <input name="discord_role_id" value="${value("discord_role_id")}" placeholder="Optional">
              </label>
            </div>
          </section>

          <details class="editor-advanced">
            <summary>
              <span><strong>Advanced product content</strong><small>Descriptions, features, requirements, and instructions</small></span>
              <b>＋</b>
            </summary>

            <div class="editor-fields">
              <label class="editor-field editor-span-2">
                <span>Full description</span>
                <textarea name="full_description" rows="5" placeholder="Full product description...">${value("full_description")}</textarea>
              </label>

              <label class="editor-field">
                <span>Features</span>
                <textarea name="features" rows="5" placeholder="One feature per line">${escapeHTML(listValue(product?.features))}</textarea>
                <small>Enter one feature per line.</small>
              </label>

              <label class="editor-field">
                <span>Supported AI tools</span>
                <textarea name="supported_tools" rows="5" placeholder="Claude&#10;ChatGPT&#10;Gemini">${escapeHTML(listValue(product?.supported_tools))}</textarea>
                <small>Enter one tool per line.</small>
              </label>

              <label class="editor-field">
                <span>Requirements</span>
                <textarea name="requirements" rows="5" placeholder="One requirement per line">${escapeHTML(listValue(product?.requirements))}</textarea>
              </label>

              <label class="editor-field">
                <span>Instructions</span>
                <textarea name="instructions" rows="5" placeholder="One step per line">${escapeHTML(listValue(product?.instructions))}</textarea>
              </label>
            </div>
          </details>

          <details class="editor-advanced">
            <summary>
              <span><strong>Storefront settings</strong><small>URL, sorting, and product visibility</small></span>
              <b>＋</b>
            </summary>

            <div class="editor-fields">
              <label class="editor-field">
                <span>Product URL slug</span>
                <input name="slug" value="${value("slug")}" placeholder="auto-generated-from-name">
              </label>

              <label class="editor-field">
                <span>Display order</span>
                <input name="display_order" type="number" min="0" step="1" value="${value("display_order", String(products.length + 1))}">
                <small>Lower numbers appear first.</small>
              </label>

              <label class="editor-field editor-span-2">
                <span>Updated label</span>
                <input name="updated_label" value="${value("updated_label")}" placeholder="e.g. UPDATED DECEMBER 2026">
              </label>

              <div class="editor-toggle-row editor-span-2">
                <label><input type="checkbox" name="is_active" ${product?.is_active ? "checked" : ""}><span><strong>Published</strong><small>Show this product in the storefront.</small></span></label>
                <label><input type="checkbox" name="is_featured" ${product?.is_featured ? "checked" : ""}><span><strong>Featured</strong><small>Highlight this product in the store.</small></span></label>
              </div>
            </div>
          </details>

          <div class="product-editor-error" id="product-editor-error" hidden></div>

          <footer class="product-editor-footer">
            <button type="button" class="product-button product-button-secondary" data-close-editor>Cancel</button>
            <button type="submit" class="product-button product-button-primary">
              ${editing ? "Save changes" : "Create product"}
            </button>
          </footer>
        </form>
      </section>
    </div>
  `;

  const close = () => { root.innerHTML = ""; };

  root.querySelectorAll("[data-close-editor]").forEach((button) => {
    button.addEventListener("click", close);
  });

  root.querySelector("#product-editor-backdrop").addEventListener("click", (event) => {
    if (event.target.id === "product-editor-backdrop") close();
  });

  const form = root.querySelector("#product-editor-form");


const fileInput = form.querySelector("#product-file-input");
const dropzone = form.querySelector("#product-file-dropzone");
const fileName = form.querySelector("#product-file-name");
const removeFileButton = form.querySelector("#remove-product-file");

let removeDownload = false;

function selectDownloadFile(file) {
  if (!file) return;

  if (!file.name.toLowerCase().endsWith(".zip")) {
    showNotice("Please select a ZIP file.", true);
    return;
  }

  if (file.size > 100 * 1024 * 1024) {
    showNotice("The file must be 100MB or smaller.", true);
    return;
  }

  const transfer = new DataTransfer();
  transfer.items.add(file);
  fileInput.files = transfer.files;

  fileName.textContent = file.name;
  removeFileButton.hidden = false;
  removeDownload = false;
}

fileInput.addEventListener("change", () => {
  selectDownloadFile(fileInput.files[0]);
});

dropzone.addEventListener("dragover", (event) => {
  event.preventDefault();
  dropzone.classList.add("is-dragging");
});

dropzone.addEventListener("dragleave", () => {
  dropzone.classList.remove("is-dragging");
});

dropzone.addEventListener("drop", (event) => {
  event.preventDefault();
  dropzone.classList.remove("is-dragging");

  const file = event.dataTransfer.files[0];
  selectDownloadFile(file);
});

removeFileButton.addEventListener("click", () => {
  fileInput.value = "";
  fileName.textContent = "No product file selected";
  removeFileButton.hidden = true;
  removeDownload = true;
});


  const nameInput = form.elements.name;
  const slugInput = form.elements.slug;
  let slugTouched = Boolean(product?.slug);

  slugInput.addEventListener("input", () => { slugTouched = true; });
  nameInput.addEventListener("input", () => {
    if (!slugTouched) slugInput.value = slugify(nameInput.value);
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const submitButton = form.querySelector('[type="submit"]');
    const errorBox = form.querySelector("#product-editor-error");
    submitButton.disabled = true;
    submitButton.textContent = "Saving...";
    errorBox.hidden = true;

    try {
      const data = new FormData(form);
      const name = String(data.get("name") || "").trim();
      const price = Number(data.get("price"));

      if (!name) throw new Error("Product name is required.");
      if (!Number.isFinite(price) || price < 0) throw new Error("Enter a valid product price.");

      const discountRaw = String(data.get("discount_price") || "").trim();
      const discount = discountRaw === "" ? null : Number(discountRaw);

      if (discount !== null && (!Number.isFinite(discount) || discount < 0 || discount >= price)) {
        throw new Error("Discount price must be lower than the regular price.");
      }

      let imagePath = product?.card_image_path || null;
      const imageFile = data.get("card_image");

      if (imageFile?.size) {
        if (imageFile.size > 10 * 1024 * 1024) {
          throw new Error("Product image must be 10MB or smaller.");
        }
        imagePath = await uploadProductImage(imageFile);
      }

      const lines = (key) =>
        String(data.get(key) || "")
          .split("\n")
          .map((item) => item.trim())
          .filter(Boolean);

      const payload = {
        name,
        slug: slugify(data.get("slug") || name),
        version_label: String(data.get("version_label") || "").trim() || null,
        latest_file_version: String(data.get("latest_file_version") || "").trim() || null,
        short_description: String(data.get("short_description") || "").trim(),
        description: String(data.get("short_description") || "").trim(),
        full_description: String(data.get("full_description") || "").trim(),
        price,
        currency: data.get("currency") || "PHP",
        discount_price: discount,
        discount_label: String(data.get("discount_label") || "").trim() || null,
        delivery_note: String(data.get("delivery_note") || "").trim() || null,
        zip_storage_path: String(data.get("zip_storage_path") || "").trim() || null,
        discord_role_id: String(data.get("discord_role_id") || "").trim() || null,
        card_image_path: imagePath,
        features: lines("features"),
        supported_tools: lines("supported_tools"),
        requirements: lines("requirements"),
        instructions: lines("instructions"),
        display_order: Number(data.get("display_order") || 0),
        updated_label: String(data.get("updated_label") || "").trim() || null,
        is_active: form.elements.is_active.checked,
        is_featured: form.elements.is_featured.checked,
      };


let downloadPath = product?.zip_storage_path || null;

if (removeDownload) {
  downloadPath = null;
}

const downloadFile = data.get("product_file");

if (downloadFile?.size) {
  submitButton.textContent = "Uploading product file...";

  downloadPath = await uploadProductDownload(downloadFile);
}

payload.zip_storage_path = downloadPath;


      const saved = await saveProduct(payload, product?.id || null);

      if (product) {
        products = products.map((item) => item.id === product.id ? saved : item);
      } else {
        products.push(saved);
      }

      close();
      refreshCatalog();
      showNotice(editing ? "Product changes saved." : "Product created.");
    } catch (error) {
      errorBox.textContent = error.message || "Unable to save product.";
      errorBox.hidden = false;
      submitButton.disabled = false;
      submitButton.textContent = editing ? "Save changes" : "Create product";
    }
  });
}

async function openSamplesManager(product) {
  const root = document.querySelector("#product-modal-root");

  root.innerHTML = `
    <div class="product-modal-backdrop" id="samples-backdrop">
      <section class="product-editor-modal samples-modal" role="dialog" aria-modal="true" aria-labelledby="samples-title">
        <header class="product-editor-header">
          <div>
            <p class="panel-kicker">PRODUCT MEDIA</p>
            <h2 id="samples-title">Samples & previews</h2>
            <p>${escapeHTML(product.name)}</p>
          </div>
          <button type="button" class="product-modal-close" data-close-samples>×</button>
        </header>

        <form id="sample-form" class="sample-create-form">
          <h3>Add a sample</h3>

          <div class="editor-fields">
            <label class="editor-field editor-span-2">
              <span>Sample title <b>*</b></span>
              <input name="title" required maxlength="100" placeholder="e.g. Character animation preview">
            </label>

            <label class="editor-field editor-span-2">
              <span>Description</span>
              <input name="description" placeholder="Short description of this sample">
            </label>

            <label class="editor-field editor-span-2">
              <span>Video URL</span>
              <input name="video_url" type="url" placeholder="Optional YouTube or hosted video URL">
            </label>

            <label class="editor-field">
              <span>Upload video</span>
              <input name="video_file" type="file" accept="video/mp4,video/webm">
            </label>

            <label class="editor-field">
              <span>Thumbnail image</span>
              <input name="thumbnail_file" type="file" accept="image/png,image/jpeg,image/webp,image/avif">
            </label>
          </div>

          <div class="product-editor-error" id="sample-error" hidden></div>
          <div class="product-editor-footer">
            <button type="submit" class="product-button product-button-primary">Add sample</button>
          </div>
        </form>

        <div class="samples-list-area">
          <div class="samples-list-heading">
            <h3>Existing samples</h3>
            <span id="sample-count">Loading...</span>
          </div>
          <div id="samples-list" class="samples-list">
            ${rowsSkeleton("Loading samples")}
          </div>
        </div>
      </section>
    </div>
  `;

  const close = () => { root.innerHTML = ""; };

  root.querySelectorAll("[data-close-samples]").forEach((button) => {
    button.addEventListener("click", close);
  });

  root.querySelector("#samples-backdrop").addEventListener("click", (event) => {
    if (event.target.id === "samples-backdrop") close();
  });

  const list = root.querySelector("#samples-list");
  const count = root.querySelector("#sample-count");

  async function loadSamples() {
    try {
      const samples = await getProductSamples(product.id);
      count.textContent = `${samples.length} ${samples.length === 1 ? "sample" : "samples"}`;

      if (!samples.length) {
        list.innerHTML = `<div class="samples-empty">No samples yet. Add a video or preview above.</div>`;
        return;
      }

      list.innerHTML = samples.map((sample) => `
        <article class="sample-row">
          <div class="sample-row-info">
            <strong>${escapeHTML(sample.title)}</strong>
            <span>${escapeHTML(sample.description || "No description")}</span>
            <small>${sample.is_active ? "VISIBLE" : "HIDDEN"}</small>
          </div>
          <div class="sample-row-actions">
            <button type="button" data-sample-toggle="${sample.id}" data-active="${sample.is_active}">
              ${sample.is_active ? "Hide" : "Show"}
            </button>
            <button type="button" class="is-danger" data-sample-delete="${sample.id}">Delete</button>
          </div>
        </article>
      `).join("");

      list.querySelectorAll("[data-sample-toggle]").forEach((button) => {
        button.addEventListener("click", async () => {
          try {
            await saveProductSample(
              { is_active: button.dataset.active !== "true" },
              button.dataset.sampleToggle
            );
            await loadSamples();
          } catch (error) {
            showNotice(error.message || "Unable to update sample.", true);
          }
        });
      });

      list.querySelectorAll("[data-sample-delete]").forEach((button) => {
        button.addEventListener("click", async () => {
          const confirmed = await confirmAction({
            title: "Delete this sample?",
            message: "Customers will no longer see it. This cannot be undone.",
            confirmLabel: "Delete sample",
            danger: true,
          });
          if (!confirmed) return;

          button.setAttribute("aria-busy", "true");

          try {
            await deleteProductSample(button.dataset.sampleDelete);
            await loadSamples();
            showNotice("Sample deleted.");
          } catch (error) {
            button.removeAttribute("aria-busy");
            showNotice(error.message || "Unable to delete sample.", true);
          }
        });
      });
    } catch (error) {
      list.innerHTML = `<div class="products-error">Unable to load samples: ${escapeHTML(error.message)}</div>`;
    }
  }

  root.querySelector("#sample-form").addEventListener("submit", async (event) => {
    event.preventDefault();

    const form = event.currentTarget;
    const submit = form.querySelector('[type="submit"]');
    const errorBox = root.querySelector("#sample-error");

    submit.disabled = true;
    submit.textContent = "Uploading...";
    errorBox.hidden = true;

    try {
      const data = new FormData(form);
      const title = String(data.get("title") || "").trim();
      if (!title) throw new Error("Sample title is required.");

      const videoFile = data.get("video_file");
      const thumbnailFile = data.get("thumbnail_file");
      let videoPath = null;
      let thumbnailPath = null;

      if (videoFile?.size) videoPath = await uploadSampleFile(videoFile);
      if (thumbnailFile?.size) thumbnailPath = await uploadSampleFile(thumbnailFile);

      const videoUrl = String(data.get("video_url") || "").trim();

      if (!videoPath && !videoUrl) {
        throw new Error("Add a video URL or upload a video file.");
      }

      await saveProductSample({
        product_id: product.id,
        title,
        description: String(data.get("description") || "").trim(),
        video_url: videoUrl || null,
        video_storage_path: videoPath,
        thumbnail_path: thumbnailPath,
        is_active: true,
      });

      form.reset();
      await loadSamples();
      showNotice("Sample added.");
    } catch (error) {
      errorBox.textContent = error.message || "Unable to add sample.";
      errorBox.hidden = false;
    } finally {
      submit.disabled = false;
      submit.textContent = "Add sample";
    }
  });

  await loadSamples();
}

export async function renderProductsPage(container) {
  container.innerHTML = cardsSkeleton("Loading products");

  try {
    products = await getProducts();
    activeFilter = "all";
    searchQuery = "";
    sortMode = "display_order";
    renderPage(container);
  } catch (error) {
    console.error("Products loading failed:", error);

    container.innerHTML = `
      <div class="products-error">
        <strong>Unable to load products</strong>
        <p>${escapeHTML(error.message || "Please refresh and try again.")}</p>
      </div>
    `;
    throw error;
  }
}
