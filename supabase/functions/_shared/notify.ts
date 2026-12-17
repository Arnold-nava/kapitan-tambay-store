/**
 * Tells the owner on Discord that a receipt is waiting for review.
 * Runs after the response is sent and never fails the customer's request.
 */
export function notifyReceipt(title: string, order: {
  order_reference: string;
  product_name: string;
  amount: number;
  currency: string;
}) {
  const webhookUrl = Deno.env.get("DISCORD_ORDER_WEBHOOK_URL");
  if (!webhookUrl) return;

  const adminUrl = Deno.env.get("ADMIN_URL");

  const request = fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      // No email here: anyone in the Discord channel can read this.
      embeds: [{
        title,
        url: adminUrl ? `${adminUrl}/?order=${order.order_reference}` : undefined,
        description: adminUrl
          ? `[Open the order to review it](${adminUrl}/?order=${order.order_reference})`
          : "Open the admin to review it.",
        color: 0xf47721,
        fields: [
          { name: "Product", value: order.product_name, inline: true },
          { name: "Amount", value: `${order.currency} ${Number(order.amount).toFixed(2)}`, inline: true },
          { name: "Reference", value: order.order_reference },
        ],
      }],
      allowed_mentions: { parse: [] },
    }),
    signal: AbortSignal.timeout(10_000),
  })
    .then((response) => {
      if (!response.ok) console.error(`Order webhook returned HTTP ${response.status}.`);
    })
    // Only the error name: the message could contain the secret webhook URL.
    .catch((error) => console.error("Order webhook failed:", error.name));

  (globalThis as any).EdgeRuntime?.waitUntil(request);
}
