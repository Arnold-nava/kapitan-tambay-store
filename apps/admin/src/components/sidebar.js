
export function renderSidebar(user) {
  const email = user?.email || "Admin";

  return `
    <aside class="admin-sidebar">
      <div class="sidebar-brand">
        <div class="sidebar-brand-mark">KT</div>
        <div>
          <h2>KAPITAN TAMBAY</h2>
          <p>ADMIN PANEL</p>
        </div>
      </div>

      <div class="sidebar-section-label">WORKSPACE</div>

      <nav class="sidebar-nav">
        <button class="sidebar-link active" type="button" data-page="overview">
          <span class="sidebar-icon">▦</span>
          <span>Overview</span>
        </button>

        <button class="sidebar-link" type="button" data-page="orders">
          <span class="sidebar-icon">▤</span>
          <span>Orders</span>
        </button>
      </nav>

      <div class="sidebar-bottom">
        <div class="sidebar-account">
          <div class="sidebar-avatar">A</div>
          <div class="sidebar-account-info">
            <strong>Administrator</strong>
            <span title="${escapeHTML(email)}">${escapeHTML(email)}</span>
          </div>
        </div>

        <button class="sidebar-logout" id="admin-logout" type="button">
          <span>↪</span>
          Sign out
        </button>
      </div>
    </aside>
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
