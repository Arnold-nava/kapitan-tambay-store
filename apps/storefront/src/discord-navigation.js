
import "./discord-navigation.css";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

const header = document.querySelector(".site-header");

if (header && SUPABASE_URL && SUPABASE_KEY) {
  const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: "pkce"
    }
  });

  const escapeHTML = value =>
    String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);

  function discordLogo() {
    return `
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path fill="currentColor"
          d="M19.7 5.3A18.7 18.7 0 0 0 15.1 4l-.6 1.2a17 17 0 0 0-5 0L8.9 4a18.7 18.7 0 0 0-4.6 1.3C1.4 9.5.6 13.6 1 17.7a18.8 18.8 0 0 0 5.7 2.9l1.2-2a12 12 0 0 1-1.9-.9l.5-.4a13.4 13.4 0 0 0 13 0l.5.4a12 12 0 0 1-1.9.9l1.2 2a18.8 18.8 0 0 0 5.7-2.9c.5-4.8-.8-8.8-3.3-12.4ZM8.5 15.2c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2Zm7 0c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2Z"/>
      </svg>
    `;
  }

  function getDiscordIdentity(session) {
    const user = session?.user;
    if (!user) return null;

    const identity = user.identities?.find(
      item => item.provider === "discord"
    );

    if (user.app_metadata?.provider === "discord" || identity) {
      return identity || {
        identity_data: user.user_metadata || {}
      };
    }

    return null;
  }

  function getUsername(session) {
    const identity = getDiscordIdentity(session);
    const metadata = identity?.identity_data || {};

    return (
      metadata.username ||
      metadata.user_name ||
      metadata.full_name ||
      metadata.name ||
      "Discord account"
    );
  }

  let nav = document.querySelector("#nav-discord");

  if (!nav) {
    nav = document.createElement("div");
    nav.id = "nav-discord";
    nav.className = "nav-discord";

    const cta = header.querySelector(".nav-cta");

    if (cta) {
      header.insertBefore(nav, cta);
    } else {
      header.appendChild(nav);
    }
  }

  function renderDisconnected() {
    nav.innerHTML = `
      <button
        type="button"
        class="nav-discord-button"
        id="nav-discord-connect">
        ${discordLogo()}
        <span>Connect Discord</span>
      </button>
    `;

    nav.querySelector("#nav-discord-connect")
      ?.addEventListener("click", connectDiscord);
  }

  function renderConnected(session) {
    nav.innerHTML = `
      <div class="nav-discord-connected">
        <span class="nav-discord-avatar">${discordLogo()}</span>
        <span class="nav-discord-user">
          <strong>${escapeHTML(getUsername(session))}</strong>
          <small><i></i> Connected</small>
        </span>
        <button
          type="button"
          class="nav-discord-disconnect"
          id="nav-discord-disconnect">
          Disconnect
        </button>
      </div>
    `;

    nav.querySelector("#nav-discord-disconnect")
      ?.addEventListener("click", disconnectDiscord);
  }

  async function connectDiscord(event) {
    const button = event.currentTarget;

    button.disabled = true;
    button.innerHTML = `${discordLogo()} Connecting...`;

    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "discord",
        options: {
          redirectTo: window.location.href,
          scopes: "identify"
        }
      });

      if (error) throw error;
    } catch (error) {
      console.error("Discord connection failed:", error);
      renderDisconnected();
      showStatus(error.message || "Unable to connect Discord.");
    }
  }

  async function disconnectDiscord(event) {
    const button = event.currentTarget;

    button.disabled = true;
    button.textContent = "Disconnecting...";

    try {
      const { error } = await supabase.auth.signOut({
        scope: "local"
      });

      if (error) throw error;
    } catch (error) {
      console.error("Discord disconnect failed:", error);
      button.disabled = false;
      button.textContent = "Disconnect";
      showStatus(error.message || "Unable to disconnect Discord.");
    }
  }

  function showStatus(message) {
    let status = nav.querySelector(".nav-discord-error");

    if (!status) {
      status = document.createElement("span");
      status.className = "nav-discord-error";
      nav.appendChild(status);
    }

    status.textContent = message;
  }

  function render(session) {
    if (getDiscordIdentity(session)) {
      renderConnected(session);
    } else {
      renderDisconnected();
    }
  }

  // Remove duplicate connected rows produced by the older renderer.
  const duplicateObserver = new MutationObserver(() => {
    const rows = document.querySelectorAll("#discord-connected-state");

    rows.forEach((row, index) => {
      if (index > 0) row.remove();
    });
  });

  duplicateObserver.observe(document.body, {
    childList: true,
    subtree: true
  });

  supabase.auth.getSession().then(({ data, error }) => {
    if (error) {
      console.error("Discord session lookup failed:", error);
    }

    render(data?.session || null);
  });

  supabase.auth.onAuthStateChange((_event, session) => {
    render(session);
  });
}
