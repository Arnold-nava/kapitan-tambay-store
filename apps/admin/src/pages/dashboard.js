
import { signOut } from "../services/auth.service.js";
import { getOrders, reviewOrder } from "../services/orders.service.js";
import { renderSidebar } from "../components/sidebar.js";
import { renderOrderTable } from "../components/order-table.js";
import { renderReviewModal } from "../components/review-modal.js";
import { renderProductsPage } from "./products.js";
import { renderPaymentMethodsPage } from "./payment-methods.js";
import { renderAnnouncementPage } from "./announcement.js";
import { keepFresh } from "../services/live.js";
import { rowsSkeleton, toast } from "../components/feedback.js";
import { INSIGHT_PAGES, renderInsightsPage } from "./insights.js";

// Receipt links from the server expire after 5 minutes.
const RECEIPT_LINK_MS = 4 * 60 * 1000;

const REVIEW_DONE = {
  verified: "Payment verified. The order is queued for delivery.",
  rejected: "Order rejected. The customer is being notified.",
  resubmission_requested: "New receipt requested. The customer is being notified.",
};

function waitingReceipts(orders) {
  return orders.filter((order) => {
    const payment = Array.isArray(order.payment) ? order.payment[0] : order.payment;
    return order.status === "pending_review" && payment?.status === "pending";
  });
}

export async function renderDashboard(app, user) {
  app.innerHTML = `
    <div class="admin-layout">
      ${renderSidebar(user)}

      <main class="admin-main">
        <header class="admin-topbar">
          <div class="topbar-context">
            <span class="topbar-kicker">KAPITAN TAMBAY</span>
            <span class="topbar-divider">/</span>
            <strong id="topbar-page-name">Overview</strong>
          </div>

          <div class="topbar-right">
            <div class="topbar-live">
              <span></span>
              SYSTEM OPERATIONAL
            </div>
            <div class="topbar-user">
              <div class="topbar-avatar">KT</div>
              <div>
                <strong>Administrator</strong>
                <span>Store management</span>
              </div>
            </div>
          </div>
        </header>

        <div class="admin-content">
          <section id="overview-page" class="admin-page">
            <header class="page-heading">
              <div>
                <p class="dashboard-eyebrow">YOUR STORE AT A GLANCE</p>
                <h1>Overview<span class="heading-period">.</span></h1>
                <p class="dashboard-subtitle">
                  Monitor store activity and manage incoming orders.
                </p>
              </div>

              <button id="refresh-orders" class="refresh-button" type="button">
                <span class="button-icon">↻</span>
                Refresh data
              </button>
            </header>

            <section class="dashboard-stats">
              <article class="stat-card stat-total">
                <div class="stat-card-top">
                  <span class="stat-label">TOTAL ORDERS</span>
                  <span class="stat-icon">▤</span>
                </div>
                <strong id="stat-total"><span class="skeleton"></span></strong>
                <span class="stat-description">All recorded orders</span>
              </article>

              <article class="stat-card stat-pending">
                <div class="stat-card-top">
                  <span class="stat-label">PENDING REVIEW</span>
                  <span class="stat-icon">◷</span>
                </div>
                <strong id="stat-pending"><span class="skeleton"></span></strong>
                <span class="stat-description">Waiting for your action</span>
              </article>

              <article class="stat-card stat-verified">
                <div class="stat-card-top">
                  <span class="stat-label">VERIFIED</span>
                  <span class="stat-icon">✓</span>
                </div>
                <strong id="stat-verified"><span class="skeleton"></span></strong>
                <span class="stat-description">Successfully approved</span>
              </article>

              <article class="stat-card stat-rejected">
                <div class="stat-card-top">
                  <span class="stat-label">REJECTED</span>
                  <span class="stat-icon">×</span>
                </div>
                <strong id="stat-rejected"><span class="skeleton"></span></strong>
                <span class="stat-description">Orders not approved</span>
              </article>
            </section>

            <section class="orders-section dashboard-orders">
              <div class="orders-section-header">
                <div>
                  <p class="section-overline">ORDER MANAGEMENT</p>
                  <h2>Recent orders</h2>
                  <p>Review customer submissions and payment details.</p>
                </div>

                <button class="text-link-button" type="button" data-page-jump="orders">
                  View all orders <span>→</span>
                </button>
              </div>

              <div id="orders-content">
                ${rowsSkeleton("Loading orders")}
              </div>
            </section>

            <footer class="dashboard-footer">
              <span>KT ADMIN CONTROL CENTER</span>
              <span>SECURE MANAGEMENT ENVIRONMENT</span>
            </footer>
          </section>

          <section id="orders-page" class="admin-page" hidden>
            <header class="page-heading">
              <div>
                <p class="dashboard-eyebrow">TRANSACTION WORKSPACE</p>
                <h1>Orders<span class="heading-period">.</span></h1>
                <p class="dashboard-subtitle">
                  Review, verify, and manage customer orders.
                </p>
              </div>

              <button id="refresh-orders-page" class="refresh-button" type="button">
                <span class="button-icon">↻</span>
                Refresh data
              </button>
            </header>

            <section class="orders-section">
              <div class="orders-section-header">
                <div>
                  <p class="section-overline">ALL TRANSACTIONS</p>
                  <h2>Order records</h2>
                  <p>All customer orders submitted to your store.</p>
                </div>
              </div>

              <div id="all-orders-content">
                ${rowsSkeleton("Loading orders")}
              </div>
            </section>

            <footer class="dashboard-footer">
              <span>KT ADMIN CONTROL CENTER</span>
              <span>ORDER MANAGEMENT</span>
            </footer>
          </section>

          <section id="products-page" class="admin-page" hidden>
            <div id="products-page-content"></div>
          </section>
          
          <section id="payment-methods-page" class="admin-page" hidden>
            <div id="payment-methods-page-content"></div>
          </section>

          <section id="announcement-page" class="admin-page" hidden>
            <div id="announcement-page-content"></div>
          </section>

          ${INSIGHT_PAGES.map((page) => `
            <section id="${page}-page" class="admin-page" hidden></section>
          `).join("")}
        </div>
      </main>
    </div>

    <div id="modal-container"></div>
  `;

  const modalContainer = app.querySelector("#modal-container");
  const ordersContent = app.querySelector("#orders-content");
  const allOrdersContent = app.querySelector("#all-orders-content");
  const refreshButton = app.querySelector("#refresh-orders");
  const refreshOrdersPage = app.querySelector("#refresh-orders-page");
  const productsContainer = app.querySelector("#products-page-content");
    const paymentMethodsContainer = app.querySelector("#payment-methods-page-content");
  const announcementContainer = app.querySelector("#announcement-page-content");

  let orders = [];
  let loading = null;
  let loadedAt = 0;
  let shownTable = "";

  function updateStats() {
    app.querySelector("#stat-total").textContent = orders.length;
    app.querySelector("#stat-pending").textContent =
      orders.filter((order) => order.status === "pending_review").length;
    app.querySelector("#stat-verified").textContent =
      orders.filter((order) => order.status === "approved").length;
    app.querySelector("#stat-rejected").textContent =
      orders.filter((order) => order.status === "rejected").length;
  }

  async function loadOrders({ silent = false } = {}) {
    if (loading) {
      if (silent) return;
      // That request may predate a review, so wait and then load again.
      await loading;
    }

    loading = fetchOrders(silent);
    await loading;
    loading = null;
  }

  function showOrders(latest) {
    const known = new Set(waitingReceipts(orders).map((order) => order.id));
    const added = waitingReceipts(latest).filter((order) => !known.has(order.id));

    if (loadedAt && added.length) {
      toast(
        added.length === 1
          ? `New receipt to review: ${added[0].order_reference}`
          : `${added.length} new receipts to review`
      );
    }

    orders = latest;
    loadedAt = Date.now();
    updateStats();

    // Redraw only on real changes, so a click or keyboard focus is not lost.
    const html = renderOrderTable(orders);
    if (html === shownTable) return;

    shownTable = html;
    ordersContent.innerHTML = html;
    allOrdersContent.innerHTML = html;
  }

  async function fetchOrders(silent) {
    if (silent) {
      try {
        showOrders(await getOrders());
      } catch (error) {
        // The next check tries again. Only manual refreshes show an error.
        console.error("Live order update failed:", error);
      }
      return;
    }

    [refreshButton, refreshOrdersPage].forEach((button) => {
      if (button) {
        button.disabled = true;
        button.innerHTML = `<span class="button-icon">↻</span> Loading...`;
      }
    });

    if (!loadedAt) {
      ordersContent.innerHTML = rowsSkeleton("Loading orders");
      allOrdersContent.innerHTML = rowsSkeleton("Loading orders");
    }

    try {
      showOrders(await getOrders());
    } catch (error) {
      console.error("Unable to load orders:", error);

      // Keep showing the orders we already have.
      if (loadedAt) {
        toast(`Could not refresh orders. ${error.message}`, "error");
        return;
      }

      app.querySelectorAll(".dashboard-stats strong").forEach((stat) => {
        stat.textContent = "—";
      });

      const errorHTML = `
        <div class="dashboard-error">
          <strong>Unable to load orders.</strong>
          <p>${escapeHTML(error.message || "Please try again.")}</p>
        </div>
      `;

      shownTable = "";
      ordersContent.innerHTML = errorHTML;
      allOrdersContent.innerHTML = errorHTML;
    } finally {
      [refreshButton, refreshOrdersPage].forEach((button) => {
        if (button) {
          button.disabled = false;
          button.innerHTML = `<span class="button-icon">↻</span> Refresh data`;
        }
      });
    }
  }

  async function openReview(orderId) {
  if (Date.now() - loadedAt > RECEIPT_LINK_MS) await loadOrders();

  const order = orders.find((item) => item.id === orderId);
  if (!order) return;

  modalContainer.innerHTML = renderReviewModal(order);

  const backdrop = modalContainer.querySelector("#review-modal-backdrop");
  const closeButton = modalContainer.querySelector("#review-modal-close");

  closeButton.addEventListener("click", closeReview);

  const preview = modalContainer.querySelector(".receipt-preview");
  const receipt = preview?.firstElementChild;

  receipt?.addEventListener("load", () => {
    preview.classList.remove("skeleton");
  });

  receipt?.addEventListener("error", () => {
    preview.classList.remove("skeleton");
    preview.innerHTML = `
      <p>The receipt could not be shown. Close this window, refresh the orders and try again.</p>`;
  });

  backdrop.addEventListener("click", (event) => {
    if (event.target === backdrop) closeReview();
  });

  modalContainer.querySelectorAll("[data-review-action]").forEach((button) => {
    button.addEventListener("click", async () => {
      button.setAttribute("aria-busy", "true");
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

    if (errorElement) {
      errorElement.hidden = true;
      errorElement.textContent = "";
    }

    try {
      await reviewOrder(orderId, action, noteElement?.value || "");
      closeReview();
      toast(REVIEW_DONE[action]);
      await loadOrders();
    } catch (error) {
      if (errorElement) {
        errorElement.textContent =
          error.message || "Unable to process this review.";
        errorElement.hidden = false;
      }

      buttons.forEach((button) => {
        button.disabled = false;
        button.removeAttribute("aria-busy");
      });
    }
  }

  function bindOrderActions(container) {
    container.addEventListener("click", async (event) => {
      const button = event.target.closest("[data-review-order]");
      if (!button) return;

      button.setAttribute("aria-busy", "true");
      await openReview(button.dataset.reviewOrder);
      button.removeAttribute("aria-busy");
    });
  }

  bindOrderActions(ordersContent);
  bindOrderActions(allOrdersContent);

  refreshButton.addEventListener("click", () => loadOrders());
  refreshOrdersPage.addEventListener("click", () => loadOrders());

 async function navigateTo(page) {
  const validPages = [
    "overview",
    "orders",
    "products",
    "payment-methods",
    "announcement",
    ...INSIGHT_PAGES,
  ];
  if (!validPages.includes(page)) return;

  app.querySelectorAll("[data-page]").forEach(button => {
    button.classList.toggle("active", button.dataset.page === page);
  });

  app.querySelectorAll(".admin-page").forEach(section => {
    section.hidden = section.id !== `${page}-page`;
  });

  const pageName = app.querySelector("#topbar-page-name");
  if (pageName) {
    pageName.textContent = page === "payment-methods"
      ? "Payment methods"
      : page.charAt(0).toUpperCase() + page.slice(1);
  }

  if (INSIGHT_PAGES.includes(page)) {
    await renderInsightsPage(app.querySelector(`#${page}-page`), page);
  }

  if (page === "products" && !productsContainer.dataset.loaded) {
    productsContainer.dataset.loaded = "true";

    try {
      await renderProductsPage(productsContainer);
    } catch (error) {
      productsContainer.innerHTML = `
        <div class="dashboard-error">
          <strong>Products manager could not load.</strong>
          <p>${escapeHTML(error.message || "Please try again.")}</p>
        </div>
      `;
      delete productsContainer.dataset.loaded;
    }
  }

  if (page === "payment-methods") {
    try {
      await renderPaymentMethodsPage(paymentMethodsContainer);
    } catch (error) {
      paymentMethodsContainer.innerHTML = `
        <div class="dashboard-error">
          <strong>Payment methods manager could not load.</strong>
          <p>${escapeHTML(error.message || "Please try again.")}</p>
        </div>
      `;
    }
  }

  if (page === "announcement") {
    try {
      await renderAnnouncementPage(announcementContainer);
    } catch (error) {
      announcementContainer.innerHTML = `
        <div class="dashboard-error">
          <strong>Announcement could not load.</strong>
          <p>${escapeHTML(error.message || "Please try again.")}</p>
        </div>
      `;
    }
  }
}

  app.querySelectorAll("[data-page]").forEach((button) => {
    button.addEventListener("click", () => {
      navigateTo(button.dataset.page);
    });
  });

  app.querySelectorAll("[data-page-jump]").forEach((button) => {
    button.addEventListener("click", () => {
      navigateTo(button.dataset.pageJump);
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
      toast("Could not sign out. Please try again.", "error");
      button.disabled = false;
      button.innerHTML = `<span class="logout-icon">↗</span><span>Sign out</span>`;
    }
  });

  await loadOrders();
  keepFresh(() => loadOrders({ silent: true }), () => ordersContent.isConnected);

  // Links in Discord alerts open the order directly.
  const linkedReference = new URLSearchParams(window.location.search).get("order");

  if (linkedReference && loadedAt) {
    window.history.replaceState(null, "", window.location.pathname);
    navigateTo("orders");

    const linked = orders.find((order) => order.order_reference === linkedReference);
    if (linked) openReview(linked.id);
    else toast("That order is not in the latest 100 orders.", "error");
  }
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
