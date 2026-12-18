import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

import { createDiscordApi } from "../src/services/discord-api.js";
import {
  handleMemberJoin,
  restoreMemberRoles,
} from "../src/services/discord-bot.js";
import {
  emailWasNotSent,
  processDelivery,
} from "../src/services/delivery-worker.js";
import {
  buildOrderEmail,
  buildPurchaseDM,
  pickChannels,
  zipFileName,
} from "../src/services/messages.js";
import { createFakeSupabase } from "./fake-supabase.js";

const USER = "111";
let tables, delivery, emails, calls, member, context;

beforeEach(() => {
  // No test may reach the internet.
  globalThis.fetch = async () => new Response("", { status: 404 });
  emails = [];
  calls = [];
  member = { roles: [] };
  delivery = {
    id: "d1",
    order_id: "o1",
    channel: "discord",
    status: "processing",
    recipient: USER,
    attempt_count: 1,
    provider_message_id: null,
    last_error: null,
  };
  tables = {
    deliveries: [delivery],
    orders: [{
      id: "o1",
      order_reference: "KT-20261217-AAAAAAAA",
      access_key: "key-1",
      payment: { reviewer_note: "Too <dark>" },
      customer_id: "c1",
      product_id: "p1",
      product_name_snapshot: "Skill V1",
      status: "approved",
    }],
    products: [{
      id: "p1",
      name: "Renamed later",
      zip_storage_path: "uuid-file.zip",
      discord_role_id: "role-1",
      delivery_note: "Unzip first",
    }],
    customers: [{ id: "c1", email: "buyer@example.com", discord_user_id: USER }],
  };

  const supabase = createFakeSupabase(tables);
  context = {
    supabase,
    config: {
      supabaseUrl: "https://x.supabase.co",
      emailFrom: "Store <store@shop.ph>",
      storeUrl: "https://shop.ph",
      discordInviteUrl: "https://discord.gg/abc",
    },
    mailer: {
      async sendMail(message) {
        emails.push(message);
        return { messageId: "m1" };
      },
    },
    discord: {
      getMember: async () => member,
      getChannels: async () => [],
      addRole: async (user, role) => {
        calls.push(["role", user, role]);
        member.roles.push(role);
      },
      sendDM: async (user, content) => {
        calls.push(["dm", user, content]);
        return { sent: true, messageId: "dm1" };
      },
      sendChannelMessage: async (...args) => calls.push(["channel", ...args]),
    },
    onReleased: () => calls.push(["released"]),
  };
});

const run = () => processDelivery(context, structuredClone(delivery));

test("Discord delivery adds the role and sends one DM", async () => {
  await run();
  assert.equal(delivery.status, "sent");
  assert.equal(delivery.provider_message_id, "dm1");
  assert.deepEqual(calls.map(([name]) => name), ["role", "dm"]);
});

test("a repeated attempt does not duplicate the role or DM", async () => {
  delivery.provider_message_id = "dm-started";
  member.roles.push("role-1");
  await run();
  assert.equal(delivery.status, "sent");
  assert.deepEqual(calls, []);
});

test("buying before joining waits, then joining releases the delivery", async () => {
  member = null;
  delivery.attempt_count = 5;
  await run();
  assert.equal(delivery.status, "pending");
  assert.equal(delivery.attempt_count, 0);
  assert.ok(new Date(delivery.next_attempt_at) > new Date());

  member = { roles: [] };
  await handleMemberJoin(context, USER);
  assert.ok(new Date(delivery.next_attempt_at) <= new Date());
  assert.ok(calls.some(([name]) => name === "released"));

  delivery.status = "processing";
  await run();
  assert.equal(delivery.status, "sent");
});

test("joining releases only that person's delivery", async () => {
  member = null;
  await run();
  const before = delivery.next_attempt_at;
  await handleMemberJoin(context, "222");
  assert.equal(delivery.next_attempt_at, before);
});

test("closed DMs still count as delivered, with a note", async () => {
  context.discord.sendDM = async () => ({ sent: false });
  await run();
  assert.equal(delivery.status, "sent");
  assert.match(delivery.last_error, /does not accept Discord/);
});

test("a rejected DM is retried, an uncertain one is not", async () => {
  context.discord.sendDM = async () => {
    throw new Error("rate limited");
  };
  await run();
  assert.equal(delivery.status, "failed");
  assert.equal(delivery.provider_message_id, null);
  assert.ok(delivery.next_attempt_at);

  delivery.status = "processing";
  context.discord.sendDM = async () => {
    throw Object.assign(new Error("timeout"), { uncertain: true });
  };
  await run();
  assert.equal(delivery.status, "sent");
  assert.match(delivery.last_error, /uncertain/);
});

test("rejoining restores the roles of every delivered product", async () => {
  const sent = (role, status = "approved") => ({
    channel: "discord",
    status: "sent",
    recipient: USER,
    orders: { status, products: { discord_role_id: role } },
  });
  tables.deliveries.push(sent("role-1"), sent("role-2"), sent("role-3", "rejected"));
  member.roles.push("role-1");
  assert.equal(await restoreMemberRoles(context, USER), 1);
  assert.deepEqual(calls, [["role", USER, "role-2"]]);
});

test("email has the product name, invite link and named ZIP", async () => {
  delivery.channel = "email";
  delivery.recipient = "buyer@example.com";
  await run();
  assert.equal(delivery.status, "sent");
  assert.equal(emails.length, 1);
  assert.match(emails[0].subject, /Skill V1/);
  assert.match(emails[0].html, /discord\.gg\/abc/);
  assert.match(emails[0].text, /https:\/\/shop\.ph\/order#ref=KT-20261217-AAAAAAAA&key=key-1/);
  assert.match(emails[0].messageId, /@shop\.ph>$/);
  assert.equal(context.supabase.signed[0].options.download, "Skill-V1.zip");
});

test("email retries only when SMTP certainly refused it", async () => {
  delivery.channel = "email";
  context.mailer.sendMail = async () => {
    throw Object.assign(new Error("refused"), { code: "ESOCKET", syscall: "connect" });
  };
  await run();
  assert.equal(delivery.status, "failed");
  assert.equal(delivery.attempt_count, 1);
  assert.ok(delivery.next_attempt_at);

  delivery.status = "processing";
  context.mailer.sendMail = async () => {
    throw Object.assign(new Error("timeout"), { code: "ETIMEDOUT" });
  };
  await run();
  assert.equal(delivery.attempt_count, 5);
  assert.equal(delivery.next_attempt_at, null);
  assert.equal(emailWasNotSent({ responseCode: 550 }), true);
});

test("messages escape HTML and fit Discord's limit", () => {
  const email = buildOrderEmail({
    productName: "<b>x</b>",
    orderReference: "KT",
    downloadUrl: "https://a.test/?a=1&b=2",
  });
  assert.ok(!email.html.includes("<b>x</b>"));
  assert.ok(!email.html.includes("Join Discord"));

  const url = `https://a.test/${"u".repeat(600)}`;
  const dm = buildPurchaseDM({
    productName: "V1",
    orderReference: "KT",
    downloadUrl: url,
    note: "n".repeat(5000),
    channels: { product: ["1", "2"], help: [] },
    orderPageUrl: "https://shop.ph/order",
  });
  const { description } = dm.embeds[0];
  assert.ok(description.length <= 4096);
  assert.ok(description.includes(url));
  assert.ok(description.includes("<#1> <#2>"));
  assert.ok(!description.includes("Guides and help"));
  assert.equal(zipFileName('A/B: "C"  v1.'), "AB-C-v1.zip");
  assert.equal(zipFileName("///"), "Kapitan-Tambay-Product.zip");
});

test("Discord API: unknown member, closed DMs and lost responses", async () => {
  const api = (responses) =>
    createDiscordApi({
      token: "t",
      guildId: "g",
      fetchImpl: async () => {
        const next = responses.shift();
        if (next instanceof Error) throw next;
        return new Response(JSON.stringify(next[1]), { status: next[0] });
      },
    });

  assert.equal(await api([[404, { code: 10007 }]]).getMember("1"), null);
  await assert.rejects(api([[403, { code: 50001 }]]).getMember("1"));
  assert.deepEqual(
    await api([[200, { id: "c" }], [403, { code: 50007 }]]).sendDM("1", { content: "x" }),
    { sent: false }
  );
  await assert.rejects(
    api([[200, { id: "c" }], new Error("socket")]).sendDM("1", { content: "x" }),
    (error) => error.uncertain === true
  );
  await assert.rejects(
    api([new Error("socket")]).sendDM("1", { content: "x" }),
    (error) => !error.uncertain
  );
});

test("channel links show only what the member can open", () => {
  const guides = "1580110875618971698";
  const channel = (id, role, allow = "1024", type = 0, position = 0) => ({
    id, type, position, permission_overwrites: [{ id: role, allow }],
  });
  const channels = [
    channel("chat", "role-1", "3072", 0, 2),
    channel("updates", "role-1", "1024", 0, 1),
    channel("category", "role-1", "1024", 4),
    channel("other-product", "role-2"),
    channel("no-view", "role-1", "2048"),
    channel(guides, "member"),
  ];

  assert.deepEqual(pickChannels(channels, "role-1", ["member"]), {
    product: ["updates", "chat"],
    help: [guides],
  });
  assert.deepEqual(pickChannels(channels, null, []), { product: [], help: [] });
});

test("the product picture is sent inside the email, or left out", async (t) => {
  tables.products[0].card_image_path = "a.jpeg";
  delivery.channel = "email";
  const fetchMock = t.mock.method(globalThis, "fetch", async () =>
    new Response("img", { headers: { "content-type": "image/jpeg" } }));
  await run();
  assert.match(emails[0].html, /src="cid:product"/);
  assert.deepEqual(emails[0].attachments.map((item) => item.cid), ["banner", "product"]);

  fetchMock.mock.mockImplementation(async () => new Response("", { status: 404 }));
  delivery.status = "processing";
  await run();
  assert.equal(delivery.status, "sent");
  assert.ok(!emails[1].html.includes("<img"));
  assert.deepEqual(emails[1].attachments, []);
});

test("asking for a new receipt sends the reason and a link to that order", async () => {
  tables.orders[0].status = "pending_review";

  delivery.channel = "email_receipt_needed";
  delivery.recipient = "buyer@example.com";
  await run();
  assert.equal(delivery.status, "sent");
  assert.match(emails[0].subject, /new receipt/);
  assert.match(emails[0].html, /Too &lt;dark&gt;/);
  assert.match(emails[0].html, /order#ref=KT-20261217-AAAAAAAA&amp;key=key-1/);

  Object.assign(delivery, {
    channel: "discord_receipt_needed",
    status: "processing",
    recipient: USER,
    provider_message_id: null,
  });
  await run();
  assert.equal(delivery.status, "sent");
  // A notice must never hand out the product role.
  assert.deepEqual(calls.map(([name]) => name), ["dm"]);
  assert.match(JSON.stringify(calls[0][2]), /key=key-1/);
});

test("the order confirmation does not show an old review note", async () => {
  delivery.channel = "email_received";
  await run();
  assert.equal(delivery.status, "sent");
  assert.ok(!emails[0].html.includes("Reason"));
});

test("a final failure alerts the owner without customer details", async () => {
  const posted = [];
  globalThis.fetch = async (url, init) => {
    posted.push(JSON.parse(init.body).content);
    return new Response("", { status: 204 });
  };
  context.config.alertWebhookUrl = "https://discord.com/api/webhooks/x";
  context.config.adminUrl = "https://admin.shop.ph";
  delivery.channel = "email";
  delivery.attempt_count = 5;
  context.mailer.sendMail = async () => {
    throw Object.assign(new Error("550 buyer@example.com: no such user"), { responseCode: 550 });
  };

  await run();

  assert.equal(delivery.status, "failed");
  assert.equal(posted.length, 1);
  assert.match(posted[0], /Email with the product for KT-20261217-AAAAAAAA/);
  assert.match(posted[0], /https:\/\/admin\.shop\.ph/);
  assert.doesNotMatch(posted[0], /buyer@example\.com/);
});
