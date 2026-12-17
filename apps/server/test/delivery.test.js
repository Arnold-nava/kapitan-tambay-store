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
  parseStep,
  zipFileName,
} from "../src/services/messages.js";
import { createFakeSupabase } from "./fake-supabase.js";

const USER = "111";
let tables, delivery, emails, calls, member, context;

beforeEach(() => {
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
  assert.match(delivery.last_error, /does not accept DMs/);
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
  assert.match(emails[0].text, /https:\/\/shop\.ph\/order/);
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
    steps: Array(40).fill(`SETUP: ${"n".repeat(5000)}`),
    note: "n".repeat(5000),
    roleAssigned: true,
    orderPageUrl: "https://shop.ph/order",
  });
  const [embed] = dm.embeds;
  const size = JSON.stringify([embed.title, embed.description, embed.fields, embed.footer]).length;
  assert.ok(size <= 6500 && embed.fields.length <= 25);
  assert.ok(embed.fields.every((field) => field.value.length <= 1024));
  assert.ok(embed.description.includes(url));
  // A button URL over 512 characters makes Discord refuse the whole message.
  assert.deepEqual(
    dm.components[0].components.map((button) => button.label),
    ["My orders", "Get help"]
  );
  assert.deepEqual(parseStep("PC SETUP (once): Unzip -> open"), {
    title: "PC SETUP (once)",
    text: "Unzip → open",
  });
  assert.deepEqual(parseStep("Open: it"), { title: "", text: "Open: it" });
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
