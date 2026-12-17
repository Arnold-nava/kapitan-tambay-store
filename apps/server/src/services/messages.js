const BRAND_COLOR = 0xf47721;
const SUPPORT = {
  discord: "https://discord.com/users/911546860320227328",
  facebook: "https://www.facebook.com/navaarnld/",
};

// Discord rejects the whole message when a limit is exceeded.
const EMBED_LIMIT = 6000;
const FIELD_LIMIT = 1024;
const BUTTON_URL_LIMIT = 512;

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

/** "SETUP (once): Unzip it" -> { title: "SETUP (once)", text: "Unzip it" } */
export function parseStep(step) {
  const text = String(step).replaceAll("->", "→").trim();
  const [, label, rest] = text.match(/^([A-Z][^:a-z]*(?:\([^)]*\))?)\s*:\s+(.+)$/s) || [];

  return label ? { title: label, text: rest } : { title: "", text };
}

function money(amount, currency) {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: currency || "PHP",
  }).format(Number(amount || 0));
}

const FONT = "font-family:Arial,Helvetica,sans-serif";

/** Tables and inline styles, because Outlook and Gmail ignore most other CSS. */
export function buildOrderEmail({
  productName,
  orderReference,
  downloadUrl,
  amount = null,
  currency = "PHP",
  imageUrl = null,
  steps = [],
  note = "",
  inviteUrl = null,
  discordLinked = false,
  orderPageUrl = null,
}) {
  const discordText = discordLinked
    ? "Join our Discord server with the account you connected at checkout. Your product role is added automatically."
    : "Join our Discord server for support and product updates.";
  const parsedSteps = steps.map(parseStep);

  const button = (url, label, background) => `
              <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
                <td bgcolor="${background}" style="border-radius:8px">
                  <a href="${escapeHtml(url)}" style="display:inline-block;padding:15px 28px;${FONT};font-size:16px;font-weight:bold;color:#ffffff;text-decoration:none">${label}</a>
                </td>
              </tr></table>`;

  const section = (content, style = "") => `
          <tr><td style="padding:28px 32px;border-top:1px solid #e6e9ef;${FONT};font-size:15px;line-height:1.6;color:#334155;${style}">${content}
          </td></tr>`;

  const heading = (text) =>
    `<h2 style="margin:0 0 12px;font-size:18px;line-height:1.3;color:#0f172a">${text}</h2>`;

  const row = (label, value) => `
                <tr>
                  <td style="padding:6px 12px 6px 0;${FONT};font-size:14px;color:#64748b">${label}</td>
                  <td align="right" style="padding:6px 0;${FONT};font-size:14px;font-weight:bold;color:#0f172a">${escapeHtml(value)}</td>
                </tr>`;

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light">
    <title>Your order is ready</title>
  </head>
  <body style="margin:0;padding:0;background:#eef1f6">
    <div style="display:none;max-height:0;overflow:hidden">Your payment is approved. Download ${escapeHtml(productName)} now.</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#eef1f6">
      <tr><td align="center" style="padding:24px 12px">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="max-width:600px;border-radius:14px;overflow:hidden">
          <tr><td bgcolor="#0b1220" style="padding:20px 32px;${FONT};font-size:17px;font-weight:bold;color:#ffffff">
            KAPITAN <span style="color:#ff9147">TAMBAY</span>
          </td></tr>${imageUrl ? `
          <tr><td bgcolor="#0b1220"><img src="${escapeHtml(imageUrl)}" width="600" alt="${escapeHtml(productName)}" style="display:block;width:100%;height:auto;border:0"></td></tr>` : ""}
          <tr><td style="padding:32px;${FONT};font-size:15px;line-height:1.6;color:#334155">
              <p style="margin:0 0 8px;font-size:14px;font-weight:bold;color:#15803d">✓ Payment approved</p>
              <h1 style="margin:0 0 12px;font-size:26px;line-height:1.25;color:#0f172a">${escapeHtml(productName)} is ready</h1>
              <p style="margin:0 0 24px">Thank you for your purchase. Your files are ready to download.</p>${button(downloadUrl, "Download your product", "#c2410c")}
              <p style="margin:12px 0 0;font-size:13px;color:#64748b">This link works for 7 days.${orderPageUrl ? ` After that, get a new one from <a href="${escapeHtml(orderPageUrl)}" style="color:#c2410c">My orders</a>.` : ""}</p>
          </td></tr>${section(`
              ${heading("Order summary")}
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${row("Product", productName)}${row("Order reference", orderReference)}${amount === null ? "" : row("Paid", money(amount, currency))}
              </table>`)}${parsedSteps.length ? section(`
              ${heading("Get started")}
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${parsedSteps.map((step, index) => `
                <tr>
                  <td valign="top" width="40" style="padding:0 0 18px;${FONT};font-size:18px;font-weight:bold;color:#c2410c">${index + 1}</td>
                  <td style="padding:0 0 18px;${FONT};font-size:14px;line-height:1.6;color:#334155;word-break:break-word">${step.title ? `<strong style="color:#0f172a">${escapeHtml(step.title)}</strong><br>` : ""}${escapeHtml(step.text)}</td>
                </tr>`).join("")}
              </table>`) : ""}${note ? section(`
              ${heading("Note from the store")}
              <p style="margin:0">${escapeHtml(note).replace(/\n/g, "<br>")}</p>`) : ""}${inviteUrl ? section(`
              ${heading("Join the Discord server")}
              <p style="margin:0 0 18px">${discordText}</p>${button(inviteUrl, "Join Discord", "#4752c4")}`) : ""}${section(`
              ${heading("Need help?")}
              <p style="margin:0">Reply to this email, or message us on <a href="${SUPPORT.discord}" style="color:#c2410c">Discord</a> or <a href="${SUPPORT.facebook}" style="color:#c2410c">Facebook</a>. Include your order reference: <strong>${escapeHtml(orderReference)}</strong></p>`)}
        </table>
        <p style="margin:18px 0 0;${FONT};font-size:12px;color:#64748b">You received this because you bought from Kapitan Tambay.</p>
      </td></tr>
    </table>
  </body>
</html>`;

  const text = [
    `${productName} is ready`,
    "Your payment is approved. Thank you for your purchase.",
    `Download your product (link works for 7 days):\n${downloadUrl}`,
    `Product: ${productName}\nOrder reference: ${orderReference}` +
      (amount === null ? "" : `\nPaid: ${money(amount, currency)}`),
    parsedSteps.length &&
      `Get started:\n${parsedSteps
        .map((step, index) => `${index + 1}. ${step.title ? `${step.title}: ` : ""}${step.text}`)
        .join("\n")}`,
    note && `Note from the store:\n${note}`,
    inviteUrl && `${discordText}\n${inviteUrl}`,
    orderPageUrl && `Need a new download link? Open My orders:\n${orderPageUrl}`,
    `Need help? Reply to this email, or message us:\nDiscord: ${SUPPORT.discord}\nFacebook: ${SUPPORT.facebook}`,
  ].filter(Boolean).join("\n\n");

  return {
    subject: `Your ${productName} is ready to download (${orderReference})`,
    html,
    text,
  };
}

const clip = (text, limit) =>
  text.length > limit ? `${text.slice(0, limit - 1)}…` : text;

/** Link buttons in one row. Discord allows 5, each with a URL up to 512. */
function linkButtons(links) {
  const buttons = links
    .filter(([, url]) => url && url.length <= BUTTON_URL_LIMIT)
    .map(([label, url]) => ({ type: 2, style: 5, label, url }));

  return buttons.length ? [{ type: 1, components: buttons }] : [];
}

const embedLength = (embed) =>
  embed.title.length +
  embed.description.length +
  embed.footer.text.length +
  embed.fields.reduce((sum, field) => sum + field.name.length + field.value.length, 0);

/** Returns a Discord message body. */
export function buildPurchaseDM({
  productName,
  orderReference,
  downloadUrl,
  amount = null,
  currency = "PHP",
  imageUrl = null,
  steps = [],
  note = "",
  roleAssigned,
  orderPageUrl = null,
}) {
  const embed = {
    color: BRAND_COLOR,
    title: clip(`${productName} is ready`, 256),
    description: [
      "Your payment is approved. Thank you for your purchase!",
      `### [Download your product](${downloadUrl})`,
      `This link works for 7 days.${orderPageUrl ? " After that, get a new one from My orders." : ""}`,
    ].join("\n"),
    fields: [
      { name: "Order reference", value: `\`${orderReference}\``, inline: true },
    ],
    footer: { text: "Kapitan Tambay" },
    timestamp: new Date().toISOString(),
  };

  if (imageUrl) embed.image = { url: imageUrl };
  if (amount !== null) {
    embed.fields.push({ name: "Paid", value: money(amount, currency), inline: true });
  }
  if (roleAssigned) {
    embed.fields.push({ name: "Server role", value: "Added to your account", inline: true });
  }

  const extras = [
    ...(note ? [{ name: "Note from the store", value: clip(note, FIELD_LIMIT) }] : []),
    ...steps.map(parseStep).map((step, index) => ({
      name: clip(`${index + 1}. ${step.title || "Step"}`, 256),
      value: clip(step.text, FIELD_LIMIT),
    })),
  ];

  // Setup steps are dropped before the download link ever is.
  for (const field of extras) {
    if (embed.fields.length === 25) break;
    if (embedLength(embed) + field.name.length + field.value.length > EMBED_LIMIT) break;
    embed.fields.push(field);
  }

  return {
    embeds: [embed],
    components: linkButtons([
      ["Download", downloadUrl],
      ["My orders", orderPageUrl],
      ["Get help", SUPPORT.discord],
    ]),
  };
}

/** Returns a Discord message body. */
export function buildWelcomeMessage(userId, storeUrl = null) {
  return {
    content: `<@${userId}>`,
    embeds: [{
      color: BRAND_COLOR,
      title: "Welcome to Kapitan Tambay!",
      description: [
        "AI skills for making animated videos, plus a community to help you use them.",
        "**Already bought something?** If you connected this Discord account at checkout, your role is added automatically once your payment is approved.",
      ].join("\n\n"),
      footer: { text: "Kapitan Tambay" },
    }],
    components: linkButtons([
      ["Visit the store", storeUrl],
      ["My orders", storeUrl && `${storeUrl}/order`],
      ["Get help", SUPPORT.discord],
    ]),
  };
}
