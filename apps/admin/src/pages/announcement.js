import { supabase } from "../config/supabase.js";
import { cardsSkeleton, toast } from "../components/feedback.js";

const SETTING_KEY = "announcement";

const escapeHTML = (value = "") =>
  String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);

function renderForm(container, value) {
  const published = value.published_at
    ? new Date(value.published_at).toLocaleString("en-PH")
    : "Never";

  container.querySelector("#announcement-editor").innerHTML = `
    <form class="payment-method-editor announcement-editor" id="announcement-form">
      <label>
        <span>Title</span>
        <input name="title" maxlength="120" required
          value="${escapeHTML(value.title)}"
          placeholder="Kapitan Stickman Skill 1.5 is out!">
      </label>

      <label>
        <span>Message</span>
        <textarea name="message" rows="14" maxlength="4000"
          placeholder="Start a line with • or - for a bullet. Wrap words in **double stars** for bold.">${escapeHTML(value.message)}</textarea>
      </label>

      <label>
        <span>Button text (optional)</span>
        <input name="button_label" maxlength="40"
          value="${escapeHTML(value.button_label)}" placeholder="View skills">
      </label>

      <label>
        <span>Button link (optional)</span>
        <input name="button_url" maxlength="500"
          pattern="(https?://|/|#).*"
          title="Start with https://, / or #"
          value="${escapeHTML(value.button_url)}" placeholder="#products">
      </label>

      <label class="payment-editor-enabled">
        <input type="checkbox" name="enabled" ${value.enabled ? "checked" : ""}>
        <span>Show on the store</span>
      </label>

      <p class="dashboard-subtitle">
        Last published: ${escapeHTML(published)}. Saving shows the popup again
        to everyone, including people who closed it.
      </p>

      <div class="payment-editor-actions">
        <button type="submit" class="payment-editor-save">Save and publish</button>
      </div>
    </form>
  `;

  const form = container.querySelector("#announcement-form");

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const data = new FormData(form);
    const button = form.querySelector("[type=submit]");
    const next = {
      title: String(data.get("title") || "").trim(),
      message: String(data.get("message") || "").trim(),
      button_label: String(data.get("button_label") || "").trim(),
      button_url: String(data.get("button_url") || "").trim(),
      enabled: data.get("enabled") === "on",
      published_at: new Date().toISOString()
    };

    button.disabled = true;

    try {
      const { error } = await supabase
        .from("site_settings")
        .upsert({
          key: SETTING_KEY,
          value: next,
          updated_at: next.published_at
        }, { onConflict: "key" });

      if (error) throw error;

      toast(next.enabled
        ? "Announcement published. Visitors see it on their next visit."
        : "Announcement saved. It is hidden from the store.");
      renderForm(container, next);
    } catch (error) {
      toast(error.message || "Unable to save the announcement.", "error");
      button.disabled = false;
    }
  });
}

export async function renderAnnouncementPage(container) {
  container.innerHTML = `
    <div class="payment-methods-workspace">
      <header class="payment-methods-heading">
        <div>
          <p class="dashboard-eyebrow">STOREFRONT</p>
          <h1>Announcement<span class="heading-period">.</span></h1>
          <p class="dashboard-subtitle">
            A popup for updates and news. It shows every time someone opens the store.
          </p>
        </div>
      </header>

      <div id="announcement-editor">
        ${cardsSkeleton("Loading announcement")}
      </div>
    </div>
  `;

  const { data, error } = await supabase
    .from("site_settings")
    .select("value")
    .eq("key", SETTING_KEY)
    .maybeSingle();

  if (error) throw error;

  renderForm(container, data?.value || {});
}
