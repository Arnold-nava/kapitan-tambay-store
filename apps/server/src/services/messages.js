const BRAND_COLOR = 0xf47721;
const SUPPORT = {
  discord: "https://discord.com/users/911546860320227328",
  facebook: "https://www.facebook.com/navaarnld/",
};

// The guides-and-tutorial and ticket-area channels.
const HELP_CHANNELS = ["1580110875618971698", "1528346555298611210"];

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

function money(amount, currency) {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: currency || "PHP",
  }).format(Number(amount || 0));
}

const HELP_TEXT =
  `Need help? Reply to this email, or message us:\nDiscord: ${SUPPORT.discord}\nFacebook: ${SUPPORT.facebook}`;

const FONT = "font-family:Arial,Helvetica,sans-serif";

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

/** Tables and inline styles, because Outlook and Gmail ignore most other CSS. */
function emailPage({ title, preview, orderReference, bannerUrl, imageUrl, imageAlt, body }) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light">
    <title>${escapeHtml(title)}</title>
  </head>
  <body style="margin:0;padding:0;background:#eef1f6">
    <div style="display:none;max-height:0;overflow:hidden">${escapeHtml(preview)}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#eef1f6">
      <tr><td align="center" style="padding:24px 12px">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="max-width:600px;border-radius:14px;overflow:hidden">
          ${bannerUrl ? `<tr><td bgcolor="#f97b0b"><img src="${escapeHtml(bannerUrl)}" width="600" alt="Kapitan Tambay" style="display:block;width:100%;height:auto;border:0;font-size:17px;color:#111827"></td></tr>` : `<tr><td bgcolor="#0b1220" style="padding:20px 32px;${FONT};font-size:17px;font-weight:bold;color:#ffffff">
            KAPITAN <span style="color:#ff9147">TAMBAY</span>
          </td></tr>`}${imageUrl ? `
          <tr><td bgcolor="#0b1220"><img src="${escapeHtml(imageUrl)}" width="600" alt="${escapeHtml(imageAlt)}" style="display:block;width:100%;height:auto;border:0"></td></tr>` : ""}
${body}${section(`
              ${heading("Need help?")}
              <p style="margin:0">Reply to this email, or message us on <a href="${SUPPORT.discord}" style="color:#c2410c">Discord</a> or <a href="${SUPPORT.facebook}" style="color:#c2410c">Facebook</a>. Include your order reference: <strong>${escapeHtml(orderReference)}</strong></p>`)}
        </table>
        <p style="margin:18px 0 0;${FONT};font-size:12px;color:#64748b">You received this because of an order at Kapitan Tambay.</p>
      </td></tr>
    </table>
  </body>
</html>`;
}

export function buildOrderEmail({
  productName,
  orderReference,
  downloadUrl,
  amount = null,
  currency = "PHP",
  imageUrl = null,
  bannerUrl = null,
  guideUrl = null,
  note = "",
  inviteUrl = null,
  discordLinked = false,
  orderPageUrl = null,
}) {
  const discordText = discordLinked
    ? "Your product role and buyer channels are in our server, on the Discord account you connected."
    : "Join our Discord server for support and product updates.";

  const row = (label, value) => `
                <tr>
                  <td style="padding:6px 12px 6px 0;${FONT};font-size:14px;color:#64748b">${label}</td>
                  <td align="right" style="padding:6px 0;${FONT};font-size:14px;font-weight:bold;color:#0f172a">${escapeHtml(value)}</td>
                </tr>`;

  const html = emailPage({
    title: "Your order is ready",
    preview: `Your payment is approved. Download ${productName} now.`,
    orderReference,
    bannerUrl,
    imageUrl,
    imageAlt: productName,
    body: `<tr><td style="padding:32px;${FONT};font-size:15px;line-height:1.6;color:#334155">
              <p style="margin:0 0 8px;font-size:14px;font-weight:bold;color:#15803d">✓ Payment approved</p>
              <h1 style="margin:0 0 12px;font-size:26px;line-height:1.25;color:#0f172a">${escapeHtml(productName)} is ready</h1>
              <p style="margin:0 0 24px">Thank you for your purchase. Your files are ready to download.</p>${button(downloadUrl, "Download your product", "#c2410c")}
              <p style="margin:12px 0 0;font-size:13px;color:#64748b">This link works for 7 days.${orderPageUrl ? ` After that, get a new one from <a href="${escapeHtml(orderPageUrl)}" style="color:#c2410c">My orders</a>.` : ""}</p>${guideUrl ? `
              <p style="margin:16px 0 0"><a href="${escapeHtml(guideUrl)}" style="font-weight:bold;color:#c2410c">Read the setup guide</a></p>` : ""}
          </td></tr>${section(`
              ${heading("Order summary")}
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${row("Product", productName)}${row("Order reference", orderReference)}${amount === null ? "" : row("Paid", money(amount, currency))}
              </table>`)}${note ? section(`
              ${heading("Note from the store")}
              <p style="margin:0">${escapeHtml(note).replace(/\n/g, "<br>")}</p>`) : ""}${inviteUrl ? section(`
              ${heading("Discord")}
              <p style="margin:0 0 18px">${discordText}</p>${button(inviteUrl, discordLinked ? "Open Discord" : "Join Discord", "#4752c4")}`) : ""}`,
  });

  const text = [
    `${productName} is ready`,
    "Your payment is approved. Thank you for your purchase.",
    `Download your product (link works for 7 days):\n${downloadUrl}`,
    `Product: ${productName}\nOrder reference: ${orderReference}` +
      (amount === null ? "" : `\nPaid: ${money(amount, currency)}`),
    guideUrl && `Setup guide:\n${guideUrl}`,
    note && `Note from the store:\n${note}`,
    inviteUrl && `${discordText}\n${inviteUrl}`,
    orderPageUrl && `Need a new download link? Open My orders:\n${orderPageUrl}`,
    HELP_TEXT,
  ].filter(Boolean).join("\n\n");

  return {
    subject: `Your ${productName} is ready to download (${orderReference})`,
    html,
    text,
  };
}

/** Link buttons in one row. Discord allows 5, each with a URL up to 512. */
function linkButtons(links) {
  const buttons = links
    .filter(([, url]) => url)
    .map(([label, url]) => ({ type: 2, style: 5, label, url }));

  return [{ type: 1, components: buttons }];
}

const VIEW_CHANNEL = 1024n;
const CATEGORY = 4;

/**
 * Channels the member can open: the product's own (opened by its role),
 * then the shared guide and ticket channels.
 */
export function pickChannels(channels, productRoleId, memberRoles) {
  const opensFor = (channel, roleIds) =>
    channel.permission_overwrites.some(
      (item) => roleIds.includes(item.id) && BigInt(item.allow) & VIEW_CHANNEL
    );
  const visible = channels
    .filter((channel) => channel.type !== CATEGORY)
    .sort((a, b) => a.position - b.position);

  return {
    product: visible
      .filter((channel) => productRoleId && opensFor(channel, [productRoleId]))
      .map((channel) => channel.id),
    help: visible
      .filter((channel) =>
        HELP_CHANNELS.includes(channel.id) && opensFor(channel, memberRoles))
      .map((channel) => channel.id),
  };
}

/** Returns a Discord message body. */
export function buildPurchaseDM({
  productName,
  orderReference,
  downloadUrl,
  amount = null,
  currency = "PHP",
  imageUrl = null,
  note = "",
  channels = { product: [], help: [] },
  orderPageUrl = null,
}) {
  const links = (ids) => ids.slice(0, 5).map((id) => `<#${id}>`).join(" ");

  const embed = {
    color: BRAND_COLOR,
    title: `${productName} is ready`.slice(0, 256),
    // The download URL is too long for a Discord button.
    description: [
      `### [Download your files](${downloadUrl})`,
      channels.product.length && `**Your channels**\n${links(channels.product)}`,
      channels.help.length && `**Guides and help**\n${links(channels.help)}`,
      note && `**Note from the store**\n${note.slice(0, 1000)}`,
    ].filter(Boolean).join("\n\n"),
    footer: {
      text: [orderReference, amount !== null && money(amount, currency)]
        .filter(Boolean)
        .join(" · "),
    },
  };

  if (imageUrl) embed.image = { url: imageUrl };

  return {
    embeds: [embed],
    components: linkButtons([
      ["My orders", orderPageUrl],
      ["Get help", SUPPORT.discord],
    ]),
  };
}

const NOTICES = {
  received: {
    subject: "We received your order",
    label: "Payment being checked",
    labelColor: "#92400e",
    text: "Thank you! We're checking your payment now. We'll email you when your files are ready, so you don't need to order again.",
    button: "Track your order",
  },
  receipt_needed: {
    subject: "Action needed: please send a new receipt",
    label: "New receipt needed",
    labelColor: "#b91c1c",
    text: "We couldn't confirm your payment from the receipt you sent. Please upload a clear one on this same order. You don't need to pay or order again.",
    button: "Send a new receipt",
  },
  rejected: {
    subject: "We couldn't approve your payment",
    label: "Payment not approved",
    labelColor: "#b91c1c",
    text: "We couldn't approve the payment for this order. If you think this is a mistake, message us and we'll check it again.",
    button: "View your order",
  },
};

/** News about an order that is not approved. Returns an email and a DM. */
export function buildNotice({
  kind,
  productName,
  orderReference,
  orderPageUrl,
  reason = "",
  bannerUrl = null,
}) {
  const notice = NOTICES[kind];

  return {
    email: {
      subject: `${notice.subject} (${orderReference})`,
      html: emailPage({
        title: notice.subject,
        preview: notice.text,
        orderReference,
        bannerUrl,
        body: `<tr><td style="padding:32px;${FONT};font-size:15px;line-height:1.6;color:#334155">
              <p style="margin:0 0 8px;font-size:14px;font-weight:bold;color:${notice.labelColor}">${notice.label}</p>
              <h1 style="margin:0 0 12px;font-size:24px;line-height:1.3;color:#0f172a">${escapeHtml(productName)}</h1>
              <p style="margin:0 0 24px">${notice.text}</p>${reason ? `
              <p style="margin:0 0 24px;padding:14px 16px;background:#f1f5f9;border-radius:8px;color:#0f172a"><strong>Reason:</strong> ${escapeHtml(reason).replace(/\n/g, "<br>")}</p>` : ""}${orderPageUrl ? button(orderPageUrl, notice.button, "#c2410c") : ""}
          </td></tr>`,
      }),
      text: [
        `${notice.subject}\n${productName} (${orderReference})`,
        notice.text,
        reason && `Reason: ${reason}`,
        orderPageUrl && `${notice.button}:\n${orderPageUrl}`,
        HELP_TEXT,
      ].filter(Boolean).join("\n\n"),
    },
    dm: {
      embeds: [{
        color: BRAND_COLOR,
        title: notice.label,
        description: [
          `**${productName}**`,
          notice.text,
          reason && `**Reason:** ${reason}`,
        ].filter(Boolean).join("\n\n"),
        footer: { text: orderReference },
      }],
      components: linkButtons([
        [notice.button, orderPageUrl],
        ["Get help", SUPPORT.discord],
      ]),
    },
  };
}

/** Returns a Discord message body. */
export function buildWelcomeMessage(userId, storeUrl = null) {
  return {
    content: `<@${userId}>`,
    embeds: [{
      color: BRAND_COLOR,
      title: "Welcome to Kapitan Tambay!",
      description:
        "Bought something? Your role and buyer channels open once your payment is approved.",
      ...(storeUrl && { image: { url: `${storeUrl}/images/email-banner.jpg` } }),
    }],
    components: linkButtons([
      ["Visit the store", storeUrl],
      ["My orders", storeUrl && `${storeUrl}/order`],
      ["Get help", SUPPORT.discord],
    ]),
  };
}
