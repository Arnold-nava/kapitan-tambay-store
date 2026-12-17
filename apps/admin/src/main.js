
import "./styles/main.css";
import "./styles/login.css";
import "./styles/dashboard.css";
import "./styles/payment-methods.css";
import "./styles/feedback.css";

import { getCurrentAdmin, onAuthChange } from "./services/auth.service.js";
import { renderLogin } from "./pages/login.js";
import { renderDashboard } from "./pages/dashboard.js";

const app = document.querySelector("#app");

let currentUser = null;
let authSubscription = null;
let renderVersion = 0;

function showLoading() {
  app.innerHTML = `
    <div class="app-loading">
      <div class="loading-brand">
        <div class="loading-logo">KT</div>
        <div>
          <strong>KAPITAN TAMBAY</strong>
          <span>ADMIN CONTROL CENTER</span>
        </div>
      </div>

      <div class="loading-orbit">
        <div class="loading-orbit-ring"></div>
        <div class="loading-orbit-dot"></div>
        <div class="loading-center">KT</div>
      </div>

      <p class="loading-title">Initializing dashboard</p>
      <p class="loading-subtitle">SECURE ADMIN ENVIRONMENT</p>
    </div>
  `;
}

async function render() {
  const version = ++renderVersion;
  showLoading();

  try {
    const user = await getCurrentAdmin();

    if (version !== renderVersion) return;

    currentUser = user;

    if (!user) {
      renderLogin(app);
      return;
    }

    renderDashboard(app, user);
  } catch (error) {
    if (version !== renderVersion) return;

    console.error("Admin initialization failed:", error);
    app.textContent = "Unable to load the admin dashboard. Please refresh.";
  }
}

function initializeAuthListener() {
  const { data } = onAuthChange((event, session) => {
    if (event === "INITIAL_SESSION") return;

    const user = session?.user ?? null;

    if (
      user?.id !== currentUser?.id ||
      user?.app_metadata?.role !== currentUser?.app_metadata?.role ||
      event === "SIGNED_OUT"
    ) {
      render();
    }
  });

  authSubscription = data.subscription;
}

window.addEventListener("pagehide", () => {
  authSubscription?.unsubscribe();
});

initializeAuthListener();
render();
