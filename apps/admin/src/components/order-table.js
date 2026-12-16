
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
            const customer = order.customers || {};
            const payment = order.payments || {};
            const product = order.products || {};

            const reference = escapeHTML(order.order_reference || "—");
            const email = escapeHTML(customer.email || order.customer_email || "—");
            const productName = escapeHTML(product.name || order.product_name || "—");
            const amount = formatAmount(payment.amount ?? order.total_amount);
            const status = escapeHTML(order.status || "unknown");
            const date = formatDate(order.created_at);

            return `
              <tr>
                <td>
                  <strong>${reference}</strong>
                </td>
                <td>
                  <span class="table-primary">${email}</span>
                </td>
                <td>${productName}</td>
                <td>${amount}</td>
                <td>
                  <span class="status-badge status-${statusClass(status)}">
                    ${status.replaceAll("_", " ")}
                  </span>
                </td>
                <td>${date}</td>
                <td>
                  <button
                    class="table-action"
                    type="button"
                    data-review-order="${escapeHTML(order.id)}"
                  >
                    Review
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

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, (character) => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;",
    };

    return entities[character];
  });
}

function formatAmount(value) {
  const amount = Number(value);

  if (!Number.isFinite(amount)) return "—";

  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
  }).format(amount);
}

function formatDate(value) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleDateString("en-PH", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function statusClass(status) {
  if (status.includes("verified") || status.includes("completed")) {
    return "success";
  }

  if (status.includes("rejected") || status.includes("cancelled")) {
    return "danger";
  }

  if (status.includes("pending")) {
    return "warning";
  }

  return "neutral";
}
