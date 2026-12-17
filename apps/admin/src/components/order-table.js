
export function renderOrderTable(orders = []) {
  if (!orders.length) {
    return `
      <div class="empty-state">
        <div class="empty-state-icon">▤</div>
        <h3>No orders yet</h3>
        <p>Customer orders will appear here.</p>
      </div>
    `;
  }

  return `
    <div class="orders-table-wrapper">
      <table class="orders-table">
        <thead>
          <tr>
            <th>ORDER</th>
            <th>CUSTOMER</th>
            <th>PRODUCT</th>
            <th>AMOUNT</th>
            <th>STATUS</th>
            <th>DATE</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          ${orders.map((order) => {
            const customer = getRelatedRecord(order.customer);
            const status = String(order.status || "unknown");

            return `
              <tr>
                <td>
                  <strong>${escapeHTML(order.order_reference || "—")}</strong>
                </td>
                <td>
                  <span class="table-primary">
                    ${escapeHTML(customer.email || "—")}
                  </span>
                </td>
                <td>
                  ${escapeHTML(order.product_name_snapshot || "—")}
                </td>
                <td>
                  ${formatAmount(order.amount_due, order.currency)}
                </td>
                <td>
                  <span class="status-badge status-${statusClass(status)}">
                    ${escapeHTML(status.replaceAll("_", " "))}
                  </span>
                </td>
                <td>${formatDate(order.created_at)}</td>
                <td>
                  <button
                    class="table-action"
                    type="button"
                    data-review-order="${escapeHTML(order.id || "")}"
                  >
                    ${status === "pending_review" ? "Review" : "View"}
                  </button>
                </td>
              </tr>
            `;
          }).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function getRelatedRecord(value) {
  if (Array.isArray(value)) return value[0] || {};
  return value && typeof value === "object" ? value : {};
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

function formatAmount(value, currency = "PHP") {
  const amount = Number(value);

  if (!Number.isFinite(amount)) return "—";

  const currencyCode = /^[A-Z]{3}$/.test(String(currency))
    ? String(currency)
    : "PHP";

  try {
    return new Intl.NumberFormat("en-PH", {
      style: "currency",
      currency: currencyCode,
    }).format(amount);
  } catch {
    return `${currencyCode} ${amount.toLocaleString("en-PH", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
}

function formatDate(value) {
  if (!value) return "—";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleString("en-PH", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function statusClass(status) {
  if (["approved", "verified", "completed"].includes(status)) {
    return "success";
  }

  if (["rejected", "cancelled"].includes(status)) {
    return "danger";
  }

  if (
    ["pending", "pending_review", "resubmission_requested"].includes(status)
  ) {
    return "warning";
  }

  return "neutral";
}
