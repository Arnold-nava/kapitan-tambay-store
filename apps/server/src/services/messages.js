const DISCORD_MESSAGE_LIMIT = 2000;

export function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

/** File name customers see when the ZIP is downloaded. */
export function zipFileName(productName) {
  const safeName = String(productName || "")
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[.-]+$/, "");

  return `${safeName || "Kapitan-Tambay-Product"}.zip`;
}

export function buildOrderEmail({
  productName,
  orderReference,
  downloadUrl,
  note = "",
  inviteUrl = null,
  discordLinked = false,
  orderPageUrl = null,
}) {
  const discordText = discordLinked
    ? "Join our Discord server with the account you connected at checkout. Your product role is added automatically."
    : "Join our Discord server for support and product updates.";

  const button = (url, label, background) => `
    <a href="${escapeHtml(url)}" style="display:inline-block;padding:13px 22px;background:${background};color:#ffffff;text-decoration:none;border-radius:6px;font-weight:bold">${label}</a>`;

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Your order is ready</title>
  </head>
  <body style="margin:0;padding:24px;background:#f4f5f7;font-family:Arial,Helvetica,sans-serif;color:#222222;line-height:1.5">
    <div style="max-width:600px;margin:0 auto;background:#ffffff;padding:32px;border-radius:8px">
      <p style="margin:0 0 20px;font-weight:bold">KAPITAN TAMBAY</p>
      <h1 style="margin:0 0 12px;font-size:22px">Your purchase is ready</h1>
      <p>Your payment has been verified. Thank you for your purchase.</p>
      <p>
        <strong>Product:</strong> ${escapeHtml(productName)}<br>
        <strong>Order:</strong> ${escapeHtml(orderReference)}
      </p>
      <p style="margin:24px 0 8px">${button(downloadUrl, "Download your product", "#111111")}</p>
      <p style="margin:0 0 24px;font-size:13px;color:#666666">This link expires in 7 days.</p>
      ${note ? `<h2 style="font-size:16px;margin:0 0 4px">Instructions</h2>
      <p style="margin:0 0 24px">${escapeHtml(note).replace(/\n/g, "<br>")}</p>` : ""}
      ${inviteUrl ? `<h2 style="font-size:16px;margin:0 0 4px">Discord</h2>
      <p style="margin:0 0 16px">${discordText}</p>
      <p style="margin:0 0 24px">${button(inviteUrl, "Join the Discord server", "#4752c4")}</p>` : ""}
      ${orderPageUrl ? `<p style="font-size:13px;color:#666666">Link expired? Get a new one from <a href="${escapeHtml(orderPageUrl)}">your order page</a> using this email address and your order reference.</p>` : ""}
      <p style="font-size:13px;color:#666666">Questions? Reply to this email and include your order reference.</p>
    </div>
  </body>
</html>`;

  const text = [
    "Your purchase is ready",
    "Your payment has been verified. Thank you for your purchase.",
    `Product: ${productName}\nOrder: ${orderReference}`,
    `Download your product (link expires in 7 days):\n${downloadUrl}`,
    note && `Instructions:\n${note}`,
    inviteUrl && `${discordText}\n${inviteUrl}`,
    orderPageUrl &&
      `Link expired? Get a new one using this email address and your order reference:\n${orderPageUrl}`,
    "Questions? Reply to this email and include your order reference.",
  ].filter(Boolean).join("\n\n");

  return {
    subject: `Your ${productName} order ${orderReference} is ready`,
    html,
    text,
  };
}

export function buildPurchaseDM({
  productName,
  orderReference,
  downloadUrl,
  note = "",
  roleAssigned,
}) {
  const compose = (instructions) => [
    "**Your Kapitan Tambay purchase is ready!**",
    `**Product:** ${productName}\n**Order:** ${orderReference}`,
    roleAssigned && "Your product role has been added to your account.",
    `[Download your product](${downloadUrl})\nThis link expires in 7 days.`,
    instructions && `**Instructions:**\n${instructions}`,
  ].filter(Boolean).join("\n\n");

  const full = compose(note);
  if (full.length <= DISCORD_MESSAGE_LIMIT) return full;

  // Only the admin-written note is trimmed, so the download link survives.
  const overflow = full.length - DISCORD_MESSAGE_LIMIT + 1;
  const kept = note.slice(0, Math.max(0, note.length - overflow));
  return compose(kept && `${kept}…`);
}

export function buildWelcomeMessage(userId, storeUrl = null) {
  return [
    `Welcome to KAPITAN TAMBAY, <@${userId}>!`,
    "If you bought a product with this Discord account, your role is added automatically once your payment is approved.",
    storeUrl && `Store: ${storeUrl}`,
  ].filter(Boolean).join("\n");
}
