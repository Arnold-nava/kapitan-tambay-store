
export function renderReviewModal(order) {
  const customer = order.customers || {};
  const payment = order.payments || {};
  const product = order.products || {};

  const reference = escapeHTML(order.order_reference || "—");
  const email = escapeHTML(customer.email || order.customer_email || "—");
  const productName = escapeHTML(product.name || order.product_name || "—");
  const amount = formatAmount(payment.amount ?? order.total_amount);
  const paymentMethod = escapeHTML(payment.method || "—");
  const paymentReference = escapeHTML(payment.reference_number || "—");
  const receiptUrl = payment.receipt_url || null;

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
          >×</button>
        </div>

        <div class="modal-details">
                <div class="detail-item">
        <span>Discord connection</span>
        <strong>
            ${
            customer.discord_user_id
                ? `Connected${customer.discord_username
                    ? ` — ${escapeHTML(customer.discord_username)}`
                    : ""}`
                : "Not connected"
            }
        </strong>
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
            <span>Amount</span>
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
        </div>

        <div class="receipt-section">
          <h3>Payment receipt</h3>
          ${
            receiptUrl
              ? `<a href="${escapeHTML(receiptUrl)}" target="_blank" rel="noopener noreferrer">Open receipt ↗</a>`
              : `<p class="receipt-missing">Receipt is not available.</p>`
          }
        </div>

        <label class="review-note-label" for="review-note">
          Admin note <span>(optional)</span>
        </label>

        <textarea
          id="review-note"
          maxlength="1000"
          placeholder="Add a note about this review..."
          rows="3"
        ></textarea>

        <p id="review-modal-error" class="review-error" role="alert" hidden></p>

        <div class="review-actions">
          <button
            type="button"
            class="review-button reject"
            data-review-action="rejected"
          >Reject</button>

          <button
            type="button"
            class="review-button resubmit"
            data-review-action="resubmission_requested"
          >Request new receipt</button>

          <button
            type="button"
            class="review-button approve"
            data-review-action="verified"
          >Verify payment</button>
        </div>
      </section>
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
