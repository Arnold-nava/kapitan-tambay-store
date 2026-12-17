/** Short message in the corner. Errors stay longer and interrupt screen readers. */
export function toast(message, type = "success") {
  let stack = document.querySelector(".toast-stack");

  if (!stack) {
    stack = document.createElement("div");
    stack.className = "toast-stack";
    document.documentElement.append(stack);
  }

  const item = document.createElement("div");
  item.className = `toast toast-${type}`;
  item.setAttribute("role", type === "error" ? "alert" : "status");

  const text = document.createElement("span");
  text.textContent = message;

  const close = document.createElement("button");
  close.type = "button";
  close.textContent = "×";
  close.setAttribute("aria-label", "Dismiss");
  close.addEventListener("click", () => item.remove());

  item.append(text, close);
  stack.append(item);
  setTimeout(() => item.remove(), type === "error" ? 9000 : 4500);
}

/** Resolves true only when the action button is pressed. */
export function confirmAction({ title, message, confirmLabel, danger = false }) {
  const dialog = document.createElement("dialog");
  dialog.className = "confirm-dialog";
  dialog.innerHTML = `
    <form method="dialog">
      <h2></h2>
      <p></p>
      <div class="confirm-actions">
        <button value="cancel" autofocus>Cancel</button>
        <button value="confirm" class="${danger ? "is-danger" : "is-primary"}"></button>
      </div>
    </form>
  `;
  dialog.querySelector("h2").textContent = title;
  dialog.querySelector("p").textContent = message;
  dialog.querySelector('[value="confirm"]').textContent = confirmLabel;

  document.body.append(dialog);
  dialog.showModal();

  return new Promise((resolve) => {
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(dialog.returnValue === "confirm");
    });
  });
}

export function rowsSkeleton(label) {
  return `
    <div class="skeleton-rows" role="status" aria-label="${label}">
      ${'<div class="skeleton"></div>'.repeat(5)}
    </div>`;
}

export function cardsSkeleton(label) {
  return `
    <div class="skeleton-cards" role="status" aria-label="${label}">
      ${'<div class="skeleton"></div>'.repeat(3)}
    </div>`;
}
