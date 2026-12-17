import { supabase } from "../config/supabase.js";
import { cardsSkeleton, confirmAction, toast } from "../components/feedback.js";

const BUCKET = "payment-method-qr";
const SETTING_KEY = "payment_methods";

let methods = [];
let container;
let busy = false;

const escapeHTML = (value = "") =>
  String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);

async function loadMethods() {
  const { data, error } = await supabase
    .from("site_settings")
    .select("value")
    .eq("key", SETTING_KEY)
    .maybeSingle();

  if (error) throw error;

  methods = Array.isArray(data?.value) ? data.value : [];
  methods.sort((a, b) => Number(a.display_order || 0) - Number(b.display_order || 0));
}

async function saveMethods() {
  const { error } = await supabase
    .from("site_settings")
    .upsert({
      key: SETTING_KEY,
      value: methods,
      updated_at: new Date().toISOString()
    }, { onConflict: "key" });

  if (error) throw error;
}

function renderList() {
  const list = container.querySelector("#payment-method-list");

  if (!methods.length) {
    list.innerHTML = `
      <div class="payment-method-empty">
        <strong>No payment methods yet.</strong>
        <p>Add GCash, Maya, a bank account, or another payment option.</p>
      </div>
    `;
    return;
  }

  list.innerHTML = methods.map((method, index) => `
    <article class="payment-method-card">
      <div class="payment-method-card-top">
        <div>
          <span class="payment-method-order">METHOD ${String(index + 1).padStart(2, "0")}</span>
          <h3>${escapeHTML(method.name)}</h3>
          <p>${escapeHTML(method.account_name || "No account name")}</p>
        </div>
        <span class="payment-method-status ${method.enabled ? "enabled" : "disabled"}">
          ${method.enabled ? "ENABLED" : "DISABLED"}
        </span>
      </div>

      <div class="payment-method-card-details">
        <span>Account number</span>
        <strong>${escapeHTML(method.account_number || "Not set")}</strong>
      </div>

      ${method.qr_path ? `
        <img class="payment-method-qr-preview"
          src="${escapeHTML(qrUrl(method.qr_path))}"
          alt="${escapeHTML(method.name)} QR code">
      ` : `<div class="payment-method-no-qr">No QR code uploaded</div>`}

      <div class="payment-method-actions">
        <button type="button" data-action="up" data-id="${escapeHTML(method.id)}"
          ${index === 0 ? "disabled" : ""}>↑</button>
        <button type="button" data-action="down" data-id="${escapeHTML(method.id)}"
          ${index === methods.length - 1 ? "disabled" : ""}>↓</button>
        <button type="button" data-action="toggle" data-id="${escapeHTML(method.id)}">
          ${method.enabled ? "Disable" : "Enable"}
        </button>
        <button type="button" data-action="edit" data-id="${escapeHTML(method.id)}">
          Edit
        </button>
        <button type="button" class="danger" data-action="delete"
          data-id="${escapeHTML(method.id)}">Remove</button>
      </div>
    </article>
  `).join("");
}

function qrUrl(path) {
  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

function openEditor(method = null) {
  const editing = Boolean(method);

  container.querySelector("#payment-method-editor").innerHTML = `
    <div class="payment-method-editor-backdrop" id="payment-editor-backdrop">
      <form class="payment-method-editor" id="payment-editor-form">
        <div class="payment-editor-heading">
          <div>
            <span>PAYMENT CONFIGURATION</span>
            <h2>${editing ? "Edit payment method" : "Add payment method"}</h2>
          </div>
          <button type="button" id="payment-editor-close" aria-label="Close">×</button>
        </div>

        <label>
          Payment method name
          <input name="name" maxlength="80" required
            placeholder="GCash, Maya, BPI..."
            value="${escapeHTML(method?.name || "")}">
        </label>

        <label>
          Account name
          <input name="account_name" maxlength="120"
            placeholder="Account holder name"
            value="${escapeHTML(method?.account_name || "")}">
        </label>

        <label>
          Account number
          <input name="account_number" maxlength="100"
            placeholder="Mobile number or bank account number"
            value="${escapeHTML(method?.account_number || "")}">
        </label>

        <label>
          Payment instructions
          <textarea name="instructions" rows="4" maxlength="1000"
            placeholder="Tell customers how to pay.">${escapeHTML(method?.instructions || "")}</textarea>
        </label>

        <label>
          QR code image
          <input name="qr" type="file" accept="image/png,image/jpeg,image/webp">
        </label>

        ${method?.qr_path ? `
          <div class="payment-editor-current-qr">
            <img src="${escapeHTML(qrUrl(method.qr_path))}" alt="Current QR code">
            <label class="payment-remove-qr">
              <input type="checkbox" name="remove_qr">
              Remove current QR code
            </label>
          </div>
        ` : ""}

        <label class="payment-editor-enabled">
          <input type="checkbox" name="enabled" ${method?.enabled !== false ? "checked" : ""}>
          Show this payment method at checkout
        </label>

        <p class="payment-editor-error" id="payment-editor-error" hidden></p>

        <div class="payment-editor-actions">
          <button type="button" class="payment-editor-cancel" id="payment-editor-cancel">
            Cancel
          </button>
          <button type="submit" class="payment-editor-save">Save method</button>
        </div>
      </form>
    </div>
  `;

  const backdrop = container.querySelector("#payment-editor-backdrop");
  const form = container.querySelector("#payment-editor-form");

  const close = () => {
    container.querySelector("#payment-method-editor").innerHTML = "";
  };

  container.querySelector("#payment-editor-close").addEventListener("click", close);
  container.querySelector("#payment-editor-cancel").addEventListener("click", close);

  backdrop.addEventListener("click", event => {
    if (event.target === backdrop) close();
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (busy) return;

    const submit = form.querySelector('[type="submit"]');
    const errorEl = form.querySelector("#payment-editor-error");
    const data = new FormData(form);
    const file = data.get("qr");

    const name = String(data.get("name") || "").trim();
    const accountName = String(data.get("account_name") || "").trim();
    const accountNumber = String(data.get("account_number") || "").trim();
    const instructions = String(data.get("instructions") || "").trim();

    if (!name) return;

    if (file instanceof File && file.size > 0) {
      const validTypes = ["image/png", "image/jpeg", "image/webp"];
      if (!validTypes.includes(file.type) || file.size > 3 * 1024 * 1024) {
        errorEl.textContent = "Use a PNG, JPG, or WEBP image up to 3 MB.";
        errorEl.hidden = false;
        return;
      }
    }

    busy = true;
    submit.disabled = true;
    submit.textContent = "Saving...";

    let uploadedPath = null;

    try {
      let qrPath = method?.qr_path || null;

      if (file instanceof File && file.size > 0) {
        const extension = file.type === "image/png" ? "png"
          : file.type === "image/webp" ? "webp" : "jpg";

        uploadedPath = `${crypto.randomUUID()}.${extension}`;

        const { error } = await supabase.storage
          .from(BUCKET)
          .upload(uploadedPath, file, {
            contentType: file.type,
            upsert: false
          });

        if (error) throw error;
        qrPath = uploadedPath;
      }

      if (data.get("remove_qr") === "on") qrPath = null;

      const updated = {
        id: method?.id || crypto.randomUUID(),
        name,
        account_name: accountName,
        account_number: accountNumber,
        instructions,
        enabled: data.get("enabled") === "on",
        qr_path: qrPath,
        display_order: method?.display_order ?? methods.length
      };

      const oldQrPath = method?.qr_path;

      if (editing) {
        methods = methods.map(item => item.id === method.id ? updated : item);
      } else {
        methods.push(updated);
      }

      await saveMethods();

      if (oldQrPath && oldQrPath !== qrPath) {
        await supabase.storage.from(BUCKET).remove([oldQrPath]);
      }

      close();
      renderList();
      toast("Payment method saved. Storefront checkout will use the updated settings.");
    } catch (error) {
      if (uploadedPath) {
        await supabase.storage.from(BUCKET).remove([uploadedPath]);
      }

      errorEl.textContent = error.message || "Unable to save this payment method.";
      errorEl.hidden = false;
      submit.disabled = false;
      submit.textContent = "Save method";
    } finally {
      busy = false;
    }
  });
}

async function handleAction(action, id, button) {
  if (busy) return;

  const index = methods.findIndex(method => method.id === id);
  if (index < 0) return;

  const method = methods[index];

  try {
    if (action === "edit") {
      openEditor(method);
      return;
    }

    if (action === "delete") {
      const confirmed = await confirmAction({
        title: `Remove ${method.name}?`,
        message: "Customers can no longer choose it at checkout. Existing orders keep their payment details.",
        confirmLabel: "Remove",
        danger: true
      });

      if (!confirmed) return;

      busy = true;
      button.setAttribute("aria-busy", "true");

      methods.splice(index, 1);
      methods.forEach((item, i) => item.display_order = i);
      await saveMethods();

      if (method.qr_path) {
        await supabase.storage.from(BUCKET).remove([method.qr_path]);
      }

      renderList();
      toast("Payment method removed.");
      return;
    }

    busy = true;
    button.setAttribute("aria-busy", "true");

    if (action === "toggle") {
      methods[index].enabled = !methods[index].enabled;
    }

    if (action === "up" && index > 0) {
      [methods[index - 1], methods[index]] = [methods[index], methods[index - 1]];
    }

    if (action === "down" && index < methods.length - 1) {
      [methods[index + 1], methods[index]] = [methods[index], methods[index + 1]];
    }

    methods.forEach((item, i) => item.display_order = i);
    await saveMethods();
    renderList();
    toast("Payment methods updated.");
  } catch (error) {
    toast(error.message || "Unable to update payment methods.", "error");
    // If this fails too, the list keeps its last known state.
    await loadMethods().catch(() => {});
    renderList();
  } finally {
    busy = false;
  }
}

export async function renderPaymentMethodsPage(target) {
  container = target;

  container.innerHTML = `
    <div class="payment-methods-workspace">
      <header class="payment-methods-heading">
        <div>
          <p class="dashboard-eyebrow">CHECKOUT CONFIGURATION</p>
          <h1>Payment methods<span class="heading-period">.</span></h1>
          <p class="dashboard-subtitle">
            Manage the payment options customers see during checkout.
          </p>
        </div>
        <button type="button" class="payment-add-button" id="add-payment-method">
          + Add payment method
        </button>
      </header>

      <div class="payment-methods-info">
        <strong>Manual payment verification</strong>
        <p>Customers upload their receipt. Orders remain pending until you approve them.</p>
      </div>

      <div id="payment-method-list">
        ${cardsSkeleton("Loading payment methods")}
      </div>

      <div id="payment-method-editor"></div>
    </div>
  `;

  container.querySelector("#add-payment-method").addEventListener("click", () => openEditor());

  container.querySelector("#payment-method-list").addEventListener("click", event => {
    const button = event.target.closest("[data-action]");
    if (button) handleAction(button.dataset.action, button.dataset.id, button);
  });

  try {
    await loadMethods();
    renderList();
  } catch (error) {
    container.querySelector("#payment-method-list").innerHTML = `
      <div class="dashboard-error">
        <strong>Unable to load payment methods.</strong>
        <p>${escapeHTML(error.message || "Please refresh and try again.")}</p>
      </div>`;
  }
}