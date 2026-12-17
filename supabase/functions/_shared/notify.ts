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
  const storeUrl = Deno.env.get("STORE_URL");
  // Discord does not load the multi-megabyte originals. The store serves a small copy.
  const picture = storeUrl && order.card_image_path &&
    `${storeUrl}/_vercel/image?url=${
      encodeURIComponent(
        `${Deno.env.get("SUPABASE_URL")}/storage/v1/object/public/product-images/${
          encodeURI(order.card_image_path)
        }`,
      )
    }&w=640&q=75`;
  const amount = new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: order.currency || "PHP",
  }).format(Number(order.amount));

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

  const send = (url: string, body: unknown) =>
    fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });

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
