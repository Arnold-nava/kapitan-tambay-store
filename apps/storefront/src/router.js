
const path = window.location.pathname.replace(/\/+$/, "");

if (path === "/checkout") {
  await import("./checkout.js");
} else {
  // Intercept Buy Now before the existing main.js click handler.
  document.addEventListener("click", event => {
    const button = event.target.closest(".buy-button");

    if (!button) return;

    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();

    const slug = button.dataset.productSlug;

    if (slug) {
      window.location.href =
        `/checkout?slug=${encodeURIComponent(slug)}`;
    }
  }, true);

  // Keep the complete landing page visible when product details open.
  const observer = new MutationObserver(() => {
    const details = document.querySelector("#product-detail");

    if (!details || details.hidden) return;

    document.querySelectorAll("main > section").forEach(section => {
      if (section !== details) {
        section.hidden = false;
      }
    });

    details.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
  });

  const startObserver = () => {
    const details = document.querySelector("#product-detail");

    if (details) {
      observer.observe(details, {
        attributes: true,
        attributeFilter: ["hidden"]
      });
    }
  };

  // Load the existing storefront.
  await import("./main.js");

  startObserver();

  // The observer must also handle details rendered after products load.
  const waitForDetails = new MutationObserver(() => {
    const details = document.querySelector("#product-detail");

    if (details) {
      startObserver();
      waitForDetails.disconnect();
    }
  });

  waitForDetails.observe(document.body, {
    childList: true,
    subtree: true
  });
}
