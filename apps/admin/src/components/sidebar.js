export function renderSidebar(user) {
  const email = user?.email || "Admin";
  const initial = email.charAt(0).toUpperCase();

  return `
    <aside class="admin-sidebar">
      <a class="sidebar-brand" href="#" aria-label="Kapitan Tambay Admin">
        <div class="sidebar-brand-mark">KT</div>
        <div class="sidebar-brand-copy">
          <strong>KAPITAN TAMBAY</strong>
          <span>CONTROL CENTER</span>
        </div>
      </a>

      <div class="sidebar-workspace">
        <span class="workspace-indicator"></span>
        <span>MAIN WORKSPACE</span>
      </div>

      <nav class="sidebar-nav" aria-label="Main navigation">
        <p class="sidebar-section-label">MANAGEMENT</p>

        <button class="sidebar-link active" type="button" data-page="overview">
          <span class="sidebar-icon">⌂</span>
          <span class="sidebar-link-text">Overview</span>
          <span class="sidebar-link-indicator"></span>
        </button>

        <button class="sidebar-link" type="button" data-page="orders">
          <span class="sidebar-icon">▤</span>
          <span class="sidebar-link-text">Orders</span>
          <span class="sidebar-link-indicator"></span>
        </button>

        <button class="sidebar-link" type="button" data-page="products">
          <span class="sidebar-icon">▧</span>
          <span class="sidebar-link-text">Products</span>
          <span class="sidebar-link-indicator"></span>
        </button>

        <button class="sidebar-link" type="button" data-page="payment-methods">
          <span class="sidebar-icon">₱</span>
          <span class="sidebar-link-text">Payment methods</span>
          <span class="sidebar-link-indicator"></span>
        </button>

        <button class="sidebar-link" type="button" data-page="announcement">
          <span class="sidebar-icon">✦</span>
          <span class="sidebar-link-text">Announcement</span>
          <span class="sidebar-link-indicator"></span>
        </button>

        <button class="sidebar-link" type="button" data-page="deliveries">
          <span class="sidebar-icon">✉</span>
          <span class="sidebar-link-text">Deliveries</span>
          <span class="sidebar-link-indicator"></span>
        </button>

        <button class="sidebar-link" type="button" data-page="customers">
          <span class="sidebar-icon">☺</span>
          <span class="sidebar-link-text">Customers</span>
          <span class="sidebar-link-indicator"></span>
        </button>

        <button class="sidebar-link" type="button" data-page="sales">
          <span class="sidebar-icon">↑</span>
          <span class="sidebar-link-text">Sales</span>
          <span class="sidebar-link-indicator"></span>
        </button>

        <button class="sidebar-link" type="button" data-page="activity">
          <span class="sidebar-icon">≡</span>
          <span class="sidebar-link-text">Activity</span>
          <span class="sidebar-link-indicator"></span>
        </button>

        <p class="sidebar-section-label sidebar-section-spaced">SYSTEM</p>

        <div class="sidebar-system-card">
          <span class="system-pulse"></span>
          <div>
            <strong>Store connected</strong>
            <span>Admin environment active</span>
          </div>
        </div>
      </nav>

      <div class="sidebar-bottom">
        <div class="sidebar-account">
          <div class="sidebar-avatar">${escapeHTML(initial)}</div>
          <div class="sidebar-account-info">
            <strong>Administrator</strong>
            <span title="${escapeHTML(email)}">${escapeHTML(email)}</span>
          </div>
          <span class="account-status-dot"></span>
        </div>

        <button class="sidebar-logout" id="admin-logout" type="button">
          <span class="logout-icon">↗</span>
          <span>Sign out</span>
        </button>

        <div class="sidebar-version">KAPITAN TAMBAY <span>·</span> ADMIN</div>
      </div>
    </aside>
  `;
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[character]);
}