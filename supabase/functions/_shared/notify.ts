const send = (url: string, body: unknown) =>
  fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });

const formatAmount = (amount: number, currency: string) =>
  new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: currency || "PHP",
  }).format(Number(amount));

/** Discord does not load the multi-megabyte originals. The store serves a small copy. */
function pictureUrl(path?: string | null) {
  const storeUrl = Deno.env.get("STORE_URL");

  return storeUrl && path &&
    `${storeUrl}/_vercel/image?url=${
      encodeURIComponent(
        `${Deno.env.get("SUPABASE_URL")}/storage/v1/object/public/product-images/${
          encodeURI(path)
        }`,
      )
    }&w=640&q=75`;
}

/**
 * Tells the owner on Discord that a receipt is waiting for review.
 * Runs after the response is sent and never fails the customer's request.
 */
export function notifyReceipt(title: string, order: {
  order_reference: string;
  product_name: string;
  amount: number;
  currency: string;
  payment_method?: string;
  discord_username?: string | null;
  card_image_path?: string | null;
}) {
  const webhookUrl = Deno.env.get("DISCORD_ORDER_WEBHOOK_URL");
  if (!webhookUrl) return;

  const adminUrl = Deno.env.get("ADMIN_URL");
  const orderUrl = adminUrl && `${adminUrl}/?order=${order.order_reference}`;
  const logo = adminUrl && `${adminUrl}/logo.png`;
  const picture = pictureUrl(order.card_image_path);
  const amount = formatAmount(order.amount, order.currency);

  const message = {
    username: "Kapitan Tambay Sales",
    avatar_url: logo || undefined,
    // No email here: anyone in the Discord channel can read this.
    embeds: [{
      author: { name: title, icon_url: logo || undefined },
      title: order.product_name,
      url: orderUrl || undefined,
      description: `## ${amount}\n${
        orderUrl ? `[Check the receipt](${orderUrl})` : "Open the admin to check the receipt."
      }`,
      color: 0xf47721,
      thumbnail: picture ? { url: picture } : undefined,
      fields: [
        ["Paid with", order.payment_method],
        ["Discord", order.discord_username],
      ]
        .filter(([, value]) => value)
        .map(([name, value]) => ({ name, value, inline: true })),
      footer: { text: order.order_reference },
      timestamp: new Date().toISOString(),
    }],
    allowed_mentions: { parse: [] },
  };

  const button = orderUrl && {
    type: 1,
    components: [{ type: 2, style: 5, label: "Review order", url: orderUrl }],
  };

  const request = (async () => {
    try {
      let response = button
        ? await send(`${webhookUrl}?with_components=true`, { ...message, components: [button] })
        : await send(webhookUrl, message);

      // An alert without the button is better than no alert.
      if (button && response.status === 400) response = await send(webhookUrl, message);
      if (!response.ok) console.error(`Order webhook returned HTTP ${response.status}.`);
    } catch (error) {
      // Only the error name: the message could contain the secret webhook URL.
      console.error("Order webhook failed:", (error as Error).name);
    }
  })();

  (globalThis as any).EdgeRuntime?.waitUntil(request);
}

/**
 * Posts an approved sale to the public sales log channel.
 * Customers can read it: never add the buyer, the order reference or the admin address.
 */
export function notifySale(sale: {
  product_name: string;
  amount: number;
  currency: string;
  card_image_path?: string | null;
}) {
  const webhookUrl = Deno.env.get("DISCORD_SALES_WEBHOOK_URL");
  if (!webhookUrl) return;

  const picture = pictureUrl(sale.card_image_path);

  const request = send(webhookUrl, {
    embeds: [{
      author: { name: "🎉 New sale" },
      title: sale.product_name,
      url: Deno.env.get("STORE_URL") || undefined,
      description: `## ${formatAmount(sale.amount, sale.currency)}`,
      color: 0xf47721,
      thumbnail: picture ? { url: picture } : undefined,
      timestamp: new Date().toISOString(),
    }],
    allowed_mentions: { parse: [] },
  }).then(
    (response) => {
      if (!response.ok) console.error(`Sales webhook returned HTTP ${response.status}.`);
    },
    // Only the error name: the message could contain the secret webhook URL.
    (error) => console.error("Sales webhook failed:", error.name),
  );

  (globalThis as any).EdgeRuntime?.waitUntil(request);
}
