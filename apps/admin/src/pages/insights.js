import { confirmAction, rowsSkeleton, toast } from "../components/feedback.js";
import { keepFresh } from "../services/live.js";
import { getInsights, retryDelivery } from "../services/insights.service.js";

const WAITING_PREFIX = "WAITING_FOR_JOIN";

const ACTIONS = {
  order_submitted: "Order submitted",
  payment_verified: "Payment verified",
  payment_rejected: "Payment rejected",
  payment_resubmission_requested: "New receipt requested",
  receipt_resubmitted: "New receipt received",
  delivery_retried: "Delivery sent again",
};

const PAGES = {
  sales: {
    title: "Sales",
    subtitle: "Revenue from approved orders.",
    render: renderSales,
  },
  customers: {
    title: "Customers",
    subtitle: "The 200 customers with the most recent orders.",
    render: renderCustomers,
  },
  deliveries: {
    title: "Deliveries",
    subtitle: "The 200 most recently updated email and Discord deliveries.",
    render: renderDeliveries,
  },
  activity: {
    title: "Activity",
    subtitle: "The 200 latest order, payment and delivery events.",
    render: renderActivity,
  },
};

export const INSIGHT_PAGES = Object.keys(PAGES);

export async function renderInsightsPage(container, pageId) {
  const page = PAGES[pageId];

  container.innerHTML = `
    <header class="page-heading">
      <div>
        <h1>${page.title}<span class="heading-period">.</span></h1>
        <p class="dashboard-subtitle">${page.subtitle}</p>
      </div>
      <button class="refresh-button" type="button" data-refresh>
        <span class="button-icon">↻</span> Refresh data
      </button>
    </header>
    <div data-body>${rowsSkeleton(`Loading ${page.title.toLowerCase()}`)}</div>
  `;

  const body = container.querySelector("[data-body]");
  const refresh = container.querySelector("[data-refresh]");

  let shown = "";

  async function load({ silent = false } = {}) {
    if (!silent) refresh.disabled = true;

    try {
      const html = page.render(await getInsights());

      // Redraw only on real changes, so a click or keyboard focus is not lost.
      if (html !== shown) {
        shown = html;
        body.innerHTML = html;
      }
    } catch (error) {
      if (silent) {
        console.error("Live update failed:", error);
        return;
      }

      shown = "";
      body.innerHTML = `
        <div class="dashboard-error">
          <strong>Unable to load ${page.title.toLowerCase()}.</strong>
          <p>${escapeHTML(error.message)}</p>
        </div>`;
    } finally {
      refresh.disabled = false;
    }
  }

  refresh.addEventListener("click", () => load());

  body.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-retry]");
    if (!button) return;

    if (
      button.dataset.status === "sent" &&
      !(await confirmAction({
        title: "Send this again?",
        message: "It was already delivered. The customer will get it a second time.",
        confirmLabel: "Send again",
      }))
    ) {
      return;
    }

    button.disabled = true;
    button.setAttribute("aria-busy", "true");

    try {
      await retryDelivery(button.dataset.retry);
      toast("Added to the delivery queue.");
      await load();
    } catch (error) {
      toast(error.message, "error");
      button.disabled = false;
      button.removeAttribute("aria-busy");
    }
  });

  await load();
  keepFresh(
    () => load({ silent: true }),
    () => body.isConnected && !container.hidden
  );
}

function renderSales({ totals, products, months, failed_deliveries: failed }) {
  const cards = totals.map((total) => `
    ${statCard("TOTAL REVENUE", money(total.revenue, total.currency), "All approved orders")}
    ${statCard("LAST 30 DAYS", money(total.revenue_30_days, total.currency), "By order date")}
    ${statCard("APPROVED ORDERS", total.orders, `Paid in ${total.currency}`)}
  `).join("");

  return `
    <section class="dashboard-stats">
      ${cards || statCard("TOTAL REVENUE", money(0), "No approved orders yet")}
      ${statCard("FAILED DELIVERIES", failed, failed ? "Open Deliveries to send again" : "Nothing needs attention")}
    </section>
    ${table("Sales by product", ["PRODUCT", "ORDERS", "REVENUE"],
      products.map((item) => [
        `<strong>${escapeHTML(item.name)}</strong>`,
        item.orders,
        money(item.revenue, item.currency),
      ]), "No approved orders yet.")}
    ${table("Sales by month", ["MONTH", "ORDERS", "REVENUE"],
      months.map((item) => [
        formatMonth(item.month),
        item.orders,
        money(item.revenue, item.currency),
      ]), "No approved orders in the last 12 months.")}
  `;
}

function renderCustomers({ customers }) {
  return table("Customer list",
    ["CUSTOMER", "DISCORD", "ORDERS", "PRODUCTS OWNED", "LAST ORDER"],
    customers.map((customer) => [
      `<strong>${escapeHTML(customer.email)}</strong>`,
      escapeHTML(customer.discord_username || "Not linked"),
      `${customer.orders} (${customer.approved_orders} approved)`,
      escapeHTML((customer.products || []).join(", ") || "—"),
      formatDate(customer.last_order_at),
    ]), "Customers appear here after their first order.");
}

const CHANNELS = {
  email: "Email: product",
  discord: "Discord: product",
  email_received: "Email: order received",
  email_receipt_needed: "Email: new receipt",
  email_rejected: "Email: rejected",
  discord_receipt_needed: "Discord: new receipt",
  discord_rejected: "Discord: rejected",
};

function renderDeliveries({ deliveries }) {
  return table("Delivery history",
    ["ORDER", "CUSTOMER", "CHANNEL", "STATUS", "DETAILS", "UPDATED", ""],
    deliveries.map((delivery) => {
      const order = related(delivery.order);
      const waiting =
        delivery.status === "pending" &&
        delivery.last_error?.startsWith(WAITING_PREFIX);
      // Order updates can be out of date by now, so only failed ones are offered.
      const canRetry = delivery.status === "failed" ||
        (["email", "discord"].includes(delivery.channel) &&
          ["skipped", "sent"].includes(delivery.status));

      return [
        `<strong>${escapeHTML(order.order_reference || "—")}</strong>`,
        escapeHTML(related(order.customer).email || "—"),
        escapeHTML(CHANNELS[delivery.channel] || delivery.channel),
        badge(waiting ? "waiting for join" : delivery.status),
        `<span class="table-detail">${escapeHTML(
          waiting ? "Customer has not joined the server" : delivery.last_error || "—"
        )}</span>`,
        formatDate(delivery.updated_at),
        canRetry
          ? `<button class="table-action" type="button" data-retry="${escapeHTML(delivery.id)}" data-status="${escapeHTML(delivery.status)}">Send again</button>`
          : "",
      ];
    }), "Emails and Discord messages to customers appear here.");
}

function renderActivity({ logs }) {
  return table("Activity log",
    ["EVENT", "ORDER", "BY", "DETAILS", "DATE"],
    logs.map((log) => [
      `<strong>${escapeHTML(ACTIONS[log.action] || log.action.replaceAll("_", " "))}</strong>`,
      escapeHTML(related(log.order).order_reference || "—"),
      escapeHTML(log.actor_email || (log.actor_type === "admin" ? "Administrator" : "System")),
      `<span class="table-detail">${escapeHTML(log.details?.note || log.details?.channel || "—")}</span>`,
      formatDate(log.created_at),
    ]), "Nothing has happened yet.");
}

function statCard(label, value, description) {
  return `
    <article class="stat-card">
      <span class="stat-label">${escapeHTML(label)}</span>
      <strong>${escapeHTML(value)}</strong>
      <span class="stat-description">${escapeHTML(description)}</span>
    </article>`;
}

/** Cells must already be escaped HTML. */
function table(title, headings, rows, emptyText) {
  return `
    <section class="orders-section insights-section">
      <div class="orders-section-header"><h2>${title}</h2></div>
      ${rows.length ? `
        <div class="orders-table-wrapper">
          <table class="orders-table">
            <thead><tr>${headings.map((heading) => `<th>${heading}</th>`).join("")}</tr></thead>
            <tbody>
              ${rows.map((cells) => `<tr>${cells.map((cell) => `<td>${cell}</td>`).join("")}</tr>`).join("")}
            </tbody>
          </table>
        </div>` : `<div class="empty-state"><p>${emptyText}</p></div>`}
    </section>`;
}

function badge(status) {
  const tone = { sent: "success", failed: "danger", skipped: "neutral" }[status] || "warning";
  return `<span class="status-badge status-${tone}">${escapeHTML(status)}</span>`;
}

function related(value) {
  return (Array.isArray(value) ? value[0] : value) || {};
}

function money(value, currency = "PHP") {
  return new Intl.NumberFormat("en-PH", { style: "currency", currency })
    .format(Number(value || 0));
}

function formatDate(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString("en-PH", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function formatMonth(value) {
  const [year, month] = value.split("-").map(Number);
  return new Date(year, month - 1).toLocaleDateString("en-PH", {
    month: "long",
    year: "numeric",
  });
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
