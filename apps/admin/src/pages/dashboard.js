import { signOut } from "../services/auth.service.js";
import { getOrders, reviewOrder } from "../services/orders.service.js";
import { renderSidebar } from "../components/sidebar.js";
import { renderOrderTable } from "../components/order-table.js";
import { renderReviewModal } from "../components/review-modal.js";
import { renderProductsPage } from "./products.js";

export async function renderDashboard(app, user) {
  app.innerHTML = `
    <div class="admin-layout">
      ${renderSidebar(user)}

      <main class="admin-main">
        <section id="overview-page" class="admin-page">
          <header class="dashboard-header">
            <div>
              <p class="dashboard-eyebrow">STORE MANAGEMENT</p>
              <h1>Overview</h1>
              <p class="dashboard-subtitle">Manage orders and verify customer payments.</p>
            </div>

            <button id="refresh-orders" class="refresh-button" type="button">
              ↻ Refresh
            </button>
          </header>

          <section class="dashboard-stats">
            <article class="stat-card">
              <span>Total orders</span>
              <strong id="stat-total">—</strong>
            </article>
            <article class="stat-card">
              <span>Pending review</span>
              <strong id="stat-pending">—</strong>
            </article>
            <article class="stat-card">
              <span>Verified</span>
              <strong id="stat-verified">—</strong>
            </article>
            <article class="stat-card">
              <span>Rejected</span>
              <strong id="stat-rejected">—</strong>
            </article>
          </section>

          <section class="orders-section" id="orders-section">
            <div class="orders-section-header">
              <div>
                <h2>Recent orders</h2>
                <p>Review customer payments and order details.</p>
              </div>
            </div>

            <div id="orders-content">
              <div class="orders-loading">Loading orders...</div>
            </div>
          </section>
        </section>

        <section id="orders-page" class="admin-page" hidden>
          <header class="dashboard-header">
            <div>
              <p class="dashboard-eyebrow">STORE MANAGEMENT</p>
              <h1>Orders</h1>
              <p class="dashboard-subtitle">Review customer payments and order details.</p>
            </div>
            <button id="refresh-orders-page" class="refresh-button" type="button">
              ↻ Refresh
            </button>
          </header>

          <section class="orders-section">
            <div class="orders-section-header">
              <div>
                <h2>All orders</h2>
                <p>Review and process customer orders.</p>
              </div>
            </div>
            <div id="all-orders-content">
              <div class="orders-loading">Loading orders...</div>
            </div>
          </section>
        </section>

        <section id="products-page" class="admin-page" hidden>
          <div id="products-page-content"></div>
        </section>
      </main>
    </div>

    <div id="modal-container"></div>
  `;

  const modalContainer = app.querySelector("#modal-container");
  const ordersContent = app.querySelector("#orders-content");
  const allOrdersContent = app.querySelector("#all-orders-content");
  const refreshButton = app.querySelector("#refresh-orders");
  const refreshOrdersPage = app.querySelector("#refresh-orders-page");

  let orders = [];
  let loading = false;

  function updateStats() {
    app.querySelector("#stat-total").textContent = orders.length;
    app.querySelector("#stat-pending").textContent =
      orders.filter((order) => order.status === "pending_review").length;
    app.querySelector("#stat-verified").textContent =
      orders.filter((order) => order.status === "verified").length;
    app.querySelector("#stat-rejected").textContent =
      orders.filter((order) => order.status === "rejected").length;
  }

  async function loadOrders() {
    if (loading) return;

    loading = true;

    [refreshButton, refreshOrdersPage].forEach((button) => {
      if (button) {
        button.disabled = true;
        button.textContent = "Loading...";
      }
    });

    ordersContent.innerHTML = `<div class="orders-loading">Loading orders...</div>`;
    allOrdersContent.innerHTML = `<div class="orders-loading">Loading orders...</div>`;

    try {
      orders = await getOrders();
      updateStats();

      ordersContent.innerHTML = renderOrderTable(orders);
      allOrdersContent.innerHTML = renderOrderTable(orders);
    } catch (error) {
      console.error("Unable to load orders:", error);

      const errorHTML = `
        <div class="dashboard-error">
          <strong>Unable to load orders.</strong>
          <p>${escapeHTML(error.message || "Please try again.")}</p>
        </div>
      `;

      ordersContent.innerHTML = errorHTML;
      allOrdersContent.innerHTML = errorHTML;
    } finally {
      loading = false;

      [refreshButton, refreshOrdersPage].forEach((button) => {
        if (button) {
          button.disabled = false;
          button.textContent = "↻ Refresh";
        }
      });
    }
  }

  function openReview(orderId) {
    const order = orders.find((item) => item.id === orderId);
    if (!order) return;

    modalContainer.innerHTML = renderReviewModal(order);

    const backdrop = modalContainer.querySelector("#review-modal-backdrop");
    const closeButton = modalContainer.querySelector("#review-modal-close");

    closeButton.addEventListener("click", closeReview);

    backdrop.addEventListener("click", (event) => {
      if (event.target === backdrop) closeReview();
    });

    modalContainer.querySelectorAll("[data-review-action]").forEach((button) => {
      button.addEventListener("click", async () => {
        await submitReview(order.id, button.dataset.reviewAction);
      });
    });
  }

  function closeReview() {
    modalContainer.innerHTML = "";
  }

  async function submitReview(orderId, action) {
    const buttons = modalContainer.querySelectorAll("[data-review-action]");
    const errorElement = modalContainer.querySelector("#review-modal-error");
    const noteElement = modalContainer.querySelector("#review-note");

    buttons.forEach((button) => {
      button.disabled = true;
    });

    errorElement.hidden = true;
    errorElement.textContent = "";

    try {
      await reviewOrder(orderId, action, noteElement?.value || "");
      closeReview();
      await loadOrders();
    } catch (error) {
      errorElement.textContent = error.message || "Unable to process this review.";
      errorElement.hidden = false;

      buttons.forEach((button) => {
        button.disabled = false;
      });
    }
  }

  function bindOrderActions(container) {
    container.addEventListener("click", (event) => {
      const button = event.target.closest("[data-review-order]");
      if (button) openReview(button.dataset.reviewOrder);
    });
  }

  bindOrderActions(ordersContent);
  bindOrderActions(allOrdersContent);

  refreshButton.addEventListener("click", loadOrders);
  refreshOrdersPage.addEventListener("click", loadOrders);

  const productsContainer = app.querySelector("#products-page-content");

  app.querySelectorAll("[data-page]").forEach((button) => {
    button.addEventListener("click", async () => {
      const page = button.dataset.page;

      app.querySelectorAll("[data-page]").forEach((item) => {
        item.classList.toggle("active", item === button);
      });

      app.querySelectorAll(".admin-page").forEach((section) => {
        section.hidden = section.id !== `${page}-page`;
      });

      if (page === "products" && !productsContainer.dataset.loaded) {
        productsContainer.dataset.loaded = "true";

        try {
          await renderProductsPage(productsContainer);
        } catch (error) {
          productsContainer.innerHTML = `
            <div class="dashboard-error">
              <strong>Products manager could not load.</strong>
              <p>${escapeHTML(error.message)}</p>
            </div>
          `;
          delete productsContainer.dataset.loaded;
        }
      }
    });
  });

  app.querySelector("#admin-logout").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    button.textContent = "Signing out...";

    try {
      await signOut();
    } catch (error) {
      console.error("Sign out failed:", error);
      button.disabled = false;
      button.textContent = "↪ Sign out";
    }
  });

  await loadOrders();
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;",
  })[character]);
}