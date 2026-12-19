import assert from "node:assert/strict";
import { test } from "node:test";
import { notifyReceipt, notifySale } from "../functions/_shared/notify.ts";

const env = {
  ADMIN_URL: "https://admin.example",
  STORE_URL: "https://store.example",
  SUPABASE_URL: "https://db.example",
};
globalThis.Deno = { env: { get: (name) => env[name] } };

const order = {
  order_reference: "KT-SECRET",
  product_name: "Skill V1",
  amount: 300,
  currency: "PHP",
  payment_method: "Some Bank",
  discord_username: "buyer",
  card_image_path: "v1.png",
};

async function capture(run) {
  const calls = [];
  const waiting = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, body: options.body });
    return new Response(null, { status: 204 });
  };
  globalThis.EdgeRuntime = { waitUntil: (promise) => waiting.push(promise) };
  run();
  await Promise.all(waiting);
  return calls;
}

test("the public sales log shows the sale but never the buyer", async () => {
  assert.deepEqual(await capture(() => notifySale(order)), [], "off without a webhook");

  env.DISCORD_SALES_WEBHOOK_URL = "https://discord.example/sales";
  const [call] = await capture(() => notifySale(order));

  assert.equal(call.url, env.DISCORD_SALES_WEBHOOK_URL);
  assert.match(call.body, /Skill V1/);
  assert.match(call.body, /₱300\.00/);
  assert.doesNotMatch(call.body, /KT-SECRET|buyer|Some Bank|admin\.example/);
});

test("the private order alert still links to the order", async () => {
  env.DISCORD_ORDER_WEBHOOK_URL = "https://discord.example/orders";
  const [call] = await capture(() => notifyReceipt("New order", order));

  assert.equal(call.url, "https://discord.example/orders?with_components=true");
  assert.match(call.body, /₱300\.00/);
  assert.match(call.body, /admin\.example\/\?order=KT-SECRET/);
  assert.match(call.body, /store\.example\/_vercel\/image/);
});
