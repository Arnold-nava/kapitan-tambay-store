
import { signIn } from "../services/auth.service.js";

export function renderLogin(app) {
  app.innerHTML = `
    <main class="login-page">
      <section class="login-card">
        <div class="login-brand">
          <div class="login-brand-mark">KT</div>
          <div>
            <h1>KAPITAN TAMBAY</h1>
            <p>ADMIN CONTROL PANEL</p>
          </div>
        </div>

        <div class="login-heading">
          <h2>Welcome back.</h2>
          <p>Sign in to manage your store.</p>
        </div>

        <form id="admin-login-form">
          <label for="admin-email">Email address</label>
          <input
            id="admin-email"
            name="email"
            type="email"
            placeholder="admin@example.com"
            autocomplete="username"
            required
          />

          <label for="admin-password">Password</label>
          <input
            id="admin-password"
            name="password"
            type="password"
            placeholder="Enter your password"
            autocomplete="current-password"
            required
          />

          <p id="login-error" class="login-error" role="alert" hidden></p>

          <button id="login-submit" type="submit">
            Sign in
          </button>
        </form>

        <p class="login-footer">KAPITAN TAMBAY · ADMIN ACCESS ONLY</p>
      </section>
    </main>
  `;

  const passwordInput = document.querySelector(
  '#admin-login-form input[type="password"]'
);

if (passwordInput) {
  const wrapper = document.createElement("div");
  wrapper.className = "password-wrapper";

  passwordInput.parentNode.insertBefore(wrapper, passwordInput);
  wrapper.appendChild(passwordInput);

  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "password-toggle";
  toggle.textContent = "Show";
  toggle.setAttribute("aria-label", "Show password");

  wrapper.appendChild(toggle);

  toggle.addEventListener("click", () => {
    const showing = passwordInput.type === "text";

    passwordInput.type = showing ? "password" : "text";
    toggle.textContent = showing ? "Show" : "Hide";
    toggle.setAttribute(
      "aria-label",
      showing ? "Show password" : "Hide password"
    );
  });
}

  const form = app.querySelector("#admin-login-form");
  const submitButton = app.querySelector("#login-submit");
  const errorMessage = app.querySelector("#login-error");

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    errorMessage.hidden = true;
    errorMessage.textContent = "";

    const formData = new FormData(form);
    const email = String(formData.get("email") || "").trim();
    const password = String(formData.get("password") || "");

    submitButton.disabled = true;
    submitButton.textContent = "Signing in...";

    try {
      await signIn(email, password);
    } catch (error) {
      errorMessage.textContent =
        error.message || "Unable to sign in. Please try again.";
      errorMessage.hidden = false;

      submitButton.disabled = false;
      submitButton.textContent = "Sign in";
    }
  });
}
