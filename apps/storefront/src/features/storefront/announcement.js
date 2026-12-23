const SEEN_KEY = "kt-announcement-seen";
const DISCORD_INVITE = "https://discord.gg/HsReNR9Fxz";

const DISCORD_LOGO = `
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path fill="currentColor"
      d="M19.7 5.3A18.7 18.7 0 0 0 15.1 4l-.6 1.2a17 17 0 0 0-5 0L8.9 4a18.7 18.7 0 0 0-4.6 1.3C1.4 9.5.6 13.6 1 17.7a18.8 18.8 0 0 0 5.7 2.9l1.2-2a12 12 0 0 1-1.9-.9l.5-.4a13.4 13.4 0 0 0 13 0l.5.4a12 12 0 0 1-1.9.9l1.2 2a18.8 18.8 0 0 0 5.7-2.9c.5-4.8-.8-8.8-3.3-12.4ZM8.5 15.2c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2Zm7 0c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2Z"/>
  </svg>
`;

const escapeHTML = (value = "") =>
  String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);

const bold = line => line.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
const BULLET = /^[•*-]\s+/;

/** Plain text to HTML: **bold**, lines starting with • - or * become a list. */
export function formatMessage(text = "") {
  let html = "";
  let items = [];

  const flush = () => {
    if (items.length) html += `<ul>${items.join("")}</ul>`;
    items = [];
  };

  for (const raw of escapeHTML(text).split(/\r?\n/)) {
    const line = raw.trim();

    if (BULLET.test(line)) {
      items.push(`<li>${bold(line.replace(BULLET, ""))}</li>`);
    } else {
      flush();
      if (line) html += `<p>${bold(line)}</p>`;
    }
  }

  flush();
  return html;
}

/** Only web links and links inside the store: never javascript: or data:. */
export const safeLink = (url = "") =>
  /^(https?:\/\/|\/|#)/i.test(url.trim()) ? url.trim() : "";

/** Opens the announcement on every new open of the store. Once closed, it stays closed in that tab. */
export function showAnnouncement(value) {
  if (!value?.enabled || !value.title || !value.published_at) return;

  try {
    if (sessionStorage.getItem(SEEN_KEY) === value.published_at) return;
  } catch {
    // Storage blocked: show it, the customer can still close it.
  }

  const link = safeLink(value.button_url);
  const date = new Date(value.published_at).toLocaleDateString("en-PH", {
    year: "numeric",
    month: "long",
    day: "numeric"
  });

  const dialog = document.createElement("dialog");
  dialog.className = "announcement";
  dialog.setAttribute("aria-labelledby", "announcement-title");
  dialog.innerHTML = `
    <header class="announcement-header">
      <div class="announcement-meta">
        <span class="announcement-badge">New update</span>
        <span class="announcement-date">${escapeHTML(date)}</span>
      </div>
      <h2 id="announcement-title">${escapeHTML(value.title)}</h2>
      <form method="dialog">
        <button class="announcement-close" aria-label="Close">×</button>
      </form>
    </header>

    <div class="announcement-body">${formatMessage(value.message)}</div>

    <form method="dialog" class="announcement-actions">
      <a class="btn announcement-discord" href="${DISCORD_INVITE}"
        target="_blank" rel="noopener">
        ${DISCORD_LOGO} Join now on Discord
      </a>
      ${link && value.button_label
        ? `<a class="btn btn-primary" href="${escapeHTML(link)}">${escapeHTML(value.button_label)}</a>`
        : ""}
      <button class="announcement-dismiss">Got it</button>
    </form>
  `;

  dialog.addEventListener("close", () => {
    try {
      sessionStorage.setItem(SEEN_KEY, value.published_at);
    } catch {
      // Nothing to do: it shows again on the next page load.
    }
    dialog.remove();
  });

  dialog.querySelectorAll("a").forEach(a => a.addEventListener("click", () => dialog.close()));
  // A click on the dark area around the box closes it.
  dialog.addEventListener("click", event => {
    if (event.target === dialog) dialog.close();
  });

  document.body.append(dialog);
  dialog.showModal();
}
