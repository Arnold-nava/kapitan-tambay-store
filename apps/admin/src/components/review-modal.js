
export function renderReviewModal(order) {
  const customer = getRelatedRecord(order.customer);
  const payment = getRelatedRecord(order.payment);

  const status = String(order.status || "unknown");
  const waitingForReceipt =
    status === "pending_review" &&
    payment.status === "resubmission_requested";
  const canReview = status === "pending_review" && !waitingForReceipt;

  const reference = escapeHTML(order.order_reference || "—");
  const email = escapeHTML(customer.email || "—");

  const discordName = order.discord_username
    ? escapeHTML(order.discord_username)
    : "Not linked";

  const productName = escapeHTML(order.product_name_snapshot || "—");
  const amount = formatAmount(order.amount_due, order.currency);

  const paymentMethod = escapeHTML(payment.method || "—");
  const paymentReference = escapeHTML(
    payment.payment_reference || "—"
  );

  const receiptUrl = escapeHTML(safeHttpUrl(payment.receipt_url) || "");
  const isPdf = /\.pdf$/i.test(payment.receipt_storage_path || "");

  const statusLabel = escapeHTML(status.replaceAll("_", " "));

  return `
    <div class="modal-backdrop" id="review-modal-backdrop">
      <section
        class="review-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="review-modal-title"
      >
        <div class="modal-header">
          <div>
            <p class="modal-eyebrow">ORDER REVIEW</p>
            <h2 id="review-modal-title">${reference}</h2>
          </div>

          <button
            type="button"
            class="modal-close"
            id="review-modal-close"
            aria-label="Close"
          >
            ×
          </button>
        </div>

        <div class="review-layout">
        <div class="receipt-section">
          <h3>Payment receipt</h3>

          ${
            receiptUrl
              ? `
                <div class="receipt-preview skeleton">
                  ${
                    isPdf
                      ? `<iframe src="${receiptUrl}" title="Payment receipt"></iframe>`
                      : `<img src="${receiptUrl}" alt="Payment receipt for ${reference}">`
                  }
                </div>
                <a href="${receiptUrl}" target="_blank" rel="noopener noreferrer">
                  Open full size ↗
                </a>
              `
              : `<p class="receipt-missing">Receipt is not available.</p>`
          }
        </div>

        <div>
        <div class="modal-details">
          <div class="detail-item">
            <span>Order status</span>
            <strong>${statusLabel}</strong>
          </div>

          <div class="detail-item">
            <span>Discord account</span>
            <strong>${discordName}</strong>
          </div>

          <div class="detail-item">
            <span>Customer email</span>
            <strong>${email}</strong>
          </div>

          <div class="detail-item">
            <span>Product</span>
            <strong>${productName}</strong>
          </div>

          <div class="detail-item">
            <span>Amount due</span>
            <strong>${amount}</strong>
          </div>

          <div class="detail-item">
            <span>Payment method</span>
            <strong>${paymentMethod}</strong>
          </div>

          <div class="detail-item">
            <span>Payment reference</span>
            <strong>${paymentReference}</strong>
          </div>

          <div class="detail-item">
            <span>Payment submitted</span>
            <strong>${formatDate(payment.submitted_at)}</strong>
          </div>
        </div>

        ${
          canReview
            ? `
              <label
                class="review-note-label"
                for="review-note"
              >
                Note <span>(optional; the customer sees it if you reject or ask for a new receipt)</span>
              </label>

              <textarea
                id="review-note"
                maxlength="1000"
                placeholder="Add a note about this review..."
                rows="3"
              ></textarea>

              <p
                id="review-modal-error"
                class="review-error"
                role="alert"
                hidden
              ></p>

              <div class="review-actions">
                <button
                  type="button"
                  class="review-button reject"
                  data-review-action="rejected"
                >
                  Reject
                </button>

                <button
                  type="button"
                  class="review-button resubmit"
                  data-review-action="resubmission_requested"
                >
                  Request new receipt
                </button>

                <button
                  type="button"
                  class="review-button approve"
                  data-review-action="verified"
                >
                  Verify payment
                </button>
              </div>
            `
            : `
              <p class="receipt-missing">
                ${
                  waitingForReceipt
                    ? "Waiting for the customer to upload a new receipt on their order page (/order). They are not notified automatically, so please message them."
                    : "This order has already been reviewed. No further action is available."
                }
              </p>
            `
        }
        </div>
        </div>
      </section>
    </div>
  `;
}

function getRelatedRecord(value) {
  if (Array.isArray(value)) return value[0] || {};

  return value && typeof value === "object"
    ? value
    : {};
}

function safeHttpUrl(value) {
  if (!value) return null;

  try {
    const url = new URL(value);

    if (
      url.protocol === "https:" ||
      url.protocol === "http:"
    ) {
      return url.href;
    }

    return null;
  } catch {
    return null;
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
