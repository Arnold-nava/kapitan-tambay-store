
import { signOut } from "../services/auth.service.js";
import { getOrders, reviewOrder } from "../services/orders.service.js";
import { renderSidebar } from "../components/sidebar.js";
import { renderOrderTable } from "../components/order-table.js";
import { renderReviewModal } from "../components/review-modal.js";

export async function renderDashboard(app, user) {
  app.innerHTML = `
    <div class="admin-layout">
      ${renderSidebar(user)}

      <main class="admin-main">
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

        <section class="orders-section">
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
      </main>
    </div>

    <div id="modal-container"></div>
  `;

  const ordersContent = app.querySelector("#orders-content");
  const modalContainer = app.querySelector("#modal-container");
  const refreshButton = app.querySelector("#refresh-orders");

  let orders = [];
  let loading = false;

  async function loadOrders() {
    if (loading) return;

    loading = true;
    refreshButton.disabled = true;
    refreshButton.textContent = "Loading...";
    ordersContent.innerHTML = `<div class="orders-loading">Loading orders...</div>`;

    try {
      orders = await getOrders();

      updateStats();
      ordersContent.innerHTML = renderOrderTable(orders);
    } catch (error) {
      console.error("Unable to load orders:", error);

      ordersContent.innerHTML = `
        <div class="dashboard-error">
          <strong>Unable to load orders.</strong>
          <p>Please check your connection and try again.</p>
        </div>
      `;
    } finally {
      loading = false;
      refreshButton.disabled = false;
      refreshButton.textContent = "↻ Refresh";
    }
  }

  function updateStats() {
    const total = orders.length;
    const pending = orders.filter(
      (order) => order.status === "pending_review"
    ).length;
    const verified = orders.filter(
      (order) => order.status === "verified"
    ).length;
    const rejected = orders.filter(
      (order) => order.status === "rejected"
    ).length;

    app.querySelector("#stat-total").textContent = total;
    app.querySelector("#stat-pending").textContent = pending;
    app.querySelector("#stat-verified").textContent = verified;
    app.querySelector("#stat-rejected").textContent = rejected;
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
        const action = button.dataset.reviewAction;
        await submitReview(order.id, action);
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

    const note = noteElement?.value || "";

    buttons.forEach((button) => {
      button.disabled = true;
    });

    errorElement.hidden = true;
    errorElement.textContent = "";

    try {
      await reviewOrder(orderId, action, note);

      closeReview();
      await loadOrders();
    } catch (error) {
      console.error("Order review failed:", error);

      errorElement.textContent =
        error.message || "Unable to process this review.";
      errorElement.hidden = false;

      buttons.forEach((button) => {
        button.disabled = false;
      });
    }
  }

  ordersContent.addEventListener("click", (event) => {
    const reviewButton = event.target.closest("[data-review-order]");

    if (!reviewButton) return;

    openReview(reviewButton.dataset.reviewOrder);
  });

  refreshButton.addEventListener("click", loadOrders);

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
