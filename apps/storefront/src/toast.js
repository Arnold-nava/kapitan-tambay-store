/** Short message in the corner. Lives outside <body>, which pages replace. */
export function toast(message, type = "error") {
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
