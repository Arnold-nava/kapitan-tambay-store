// Runs every migration on a throwaway Postgres and checks the rules that
// decide who gets paid products and messages. Run: npm run test:db
import assert from "node:assert/strict";
import fs from "node:fs";
import { beforeEach, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const MIGRATIONS = new URL("../migrations/", import.meta.url);
const ADMIN = "00000000-0000-0000-0000-000000000001";

// The first tables were made in the Supabase dashboard, before migrations.
const BASE = `
create role anon; create role authenticated; create role service_role;
create schema cron; create schema net;
create table net.calls (url text);
create function cron.schedule(text, text, text) returns bigint language sql as 'select 1::bigint';
create function net.http_post(url text) returns bigint language sql as 'insert into net.calls values (url) returning 1::bigint';
create table products (id uuid primary key default gen_random_uuid(), name text, discord_role_id text);
create table customers (id uuid primary key default gen_random_uuid(), email text, discord_user_id text unique, discord_username text, updated_at timestamptz);
create table orders (id uuid primary key default gen_random_uuid(), customer_id uuid references customers, product_id uuid, order_reference text, product_name_snapshot text, amount_due numeric, currency text default 'PHP', status text default 'pending_review', created_at timestamptz default now(), updated_at timestamptz default now());
create table payments (id uuid primary key default gen_random_uuid(), order_id uuid references orders, method text, status text default 'pending', reviewer_user_id uuid, reviewed_at timestamptz, reviewer_note text, receipt_storage_path text, payment_reference text, submitted_at timestamptz default now());
create table deliveries (id uuid primary key default gen_random_uuid(), order_id uuid references orders, channel text, status text default 'pending', recipient text, attempt_count int default 0, provider_message_id text, sent_at timestamptz, last_error text, created_at timestamptz default now(), updated_at timestamptz default now(), unique (order_id, channel), constraint deliveries_channel_check check (channel in ('email', 'discord')));
create table order_logs (id uuid primary key default gen_random_uuid(), order_id uuid, actor_user_id uuid, actor_type text default 'system', action text, details jsonb default '{}', created_at timestamptz default now());
create table site_settings (key text primary key, value jsonb default '{}', updated_at timestamptz default now());
alter table site_settings enable row level security;
grant select on site_settings to anon, authenticated;
`;

let db;
const q = async (sql, params) => (await db.query(sql, params)).rows;

beforeEach(async () => {
  db = new PGlite();
  await db.exec(BASE);
  for (const file of fs.readdirSync(MIGRATIONS).sort()) {
    const sql = fs.readFileSync(new URL(file, MIGRATIONS), "utf8")
      .replace(/create extension if not exists pg_\w+;/g, "");
    await db.exec(sql);
  }
});

async function order(discordId = null) {
  const [customer] = await q("insert into customers (email) values ('buyer@example.com') returning id");
  const [row] = await q(
    "insert into orders (customer_id, product_name_snapshot, amount_due, discord_user_id) values ($1, 'V1', 500, $2) returning id, access_key",
    [customer.id, discordId]
  );
  await q("insert into payments (order_id, method) values ($1, 'gcash')", [row.id]);
  return row;
}

const review = (o, action) =>
  q("select admin_review_order($1, $2, 'note', $3)", [o.id, action, ADMIN]);
const resubmit = (o) => q("select resubmit_payment_receipt($1, 'new.png', '')", [o.id]);
const claim = async () =>
  (await q("select channel from claim_delivery_batch(25)")).map((r) => r.channel).sort();
const finish = () =>
  q("update deliveries set status = 'sent', attempt_count = 5 where status = 'processing'");
async function timerCalls() {
  await q("select run_deliveries()");
  const [{ n }] = await q("select count(*)::int as n from net.calls");
  await q("delete from net.calls");
  return n;
}

test("approval delivers to the email and to the Discord account of the order", async () => {
  const o = await order("111");
  await claim(); await finish();
  await review(o, "verified");
  assert.deepEqual(await claim(), ["discord", "email"]);
  const rows = await q("select recipient from deliveries where channel = 'discord'");
  assert.equal(rows[0].recipient, "111");
});

test("customers are told about each step, once", async () => {
  const o = await order("111");
  assert.deepEqual(await claim(), ["email_received"]);
  await finish();

  await review(o, "resubmission_requested");
  assert.deepEqual(await claim(), ["discord_receipt_needed", "email_receipt_needed"]);
  await finish();

  // Asked a second time: sent again.
  await resubmit(o);
  await review(o, "resubmission_requested");
  assert.deepEqual(await claim(), ["discord_receipt_needed", "email_receipt_needed"]);
  await finish();

  // Answered before the message went out: not sent.
  await resubmit(o);
  await review(o, "resubmission_requested");
  await resubmit(o);
  assert.deepEqual(await claim(), []);

  await review(o, "rejected");
  assert.deepEqual(await claim(), ["discord_rejected", "email_rejected"]);
});

test("Retry refuses a request for a receipt that was already sent", async () => {
  const o = await order();
  await claim(); await finish();
  await review(o, "resubmission_requested");
  await claim();
  await q("update deliveries set status = 'failed' where status = 'processing'");
  await resubmit(o);

  const [failed] = await q("select id from deliveries where channel = 'email_receipt_needed'");
  await assert.rejects(
    q("select admin_retry_delivery($1, $2)", [failed.id, ADMIN]),
    /out of date/
  );
  assert.equal(await timerCalls(), 0);
});

test("the timer calls the sender only when the sender has work", async () => {
  assert.equal(await timerCalls(), 0);
  const o = await order();
  assert.equal(await timerCalls(), 1);

  // Waiting for the customer to join Discord.
  await q("update deliveries set next_attempt_at = now() + interval '5 minutes'");
  assert.equal(await timerCalls(), 0);

  // A message for an order that moved on is never sent, so never called for.
  await q("update deliveries set next_attempt_at = null");
  await review(o, "verified");
  await q("update deliveries set status = 'pending' where channel = 'email_received'");
  await q("update deliveries set status = 'sent' where channel = 'email'");
  assert.equal(await timerCalls(), 0);

  // Stopped during its last try: the sender must close it.
  await q("update deliveries set status = 'processing', attempt_count = 5, locked_at = now() - interval '20 minutes' where channel = 'email'");
  assert.equal(await timerCalls(), 1);
});

test("checkout allows 5 orders a day per email and 10 an hour per connection", async () => {
  const allow = async (ip, email) =>
    (await q("select allow_checkout($1, $2) as ok", [ip, email]))[0].ok;

  for (let i = 0; i < 5; i++) assert.equal(await allow("1.1.1.1", "a@x.com"), true);
  assert.equal(await allow("2.2.2.2", "a@x.com"), false);
  for (let i = 0; i < 5; i++) assert.equal(await allow("1.1.1.1", `b${i}@x.com`), true);
  assert.equal(await allow("1.1.1.1", "c@x.com"), false);
  assert.equal(await allow(null, "d@x.com"), true);

  await q("update checkout_attempts set created_at = now() - interval '2 hours'");
  assert.equal(await allow("1.1.1.1", "e@x.com"), true);
  await q("update checkout_attempts set created_at = now() - interval '25 hours'");
  assert.equal(await allow("1.1.1.1", "a@x.com"), true);
});

test("customers and the public cannot run the store's database functions", async () => {
  const functions = [
    "admin_review_order(uuid,text,text,uuid)",
    "admin_retry_delivery(uuid,uuid)",
    "admin_store_insights()",
    "resubmit_payment_receipt(uuid,text,text)",
    "claim_delivery_batch(integer)",
    "allow_checkout(text,text)",
    "run_deliveries()",
  ];
  for (const role of ["anon", "authenticated"]) {
    for (const fn of functions) {
      const [{ ok }] = await q(`select has_function_privilege('${role}', 'public.${fn}', 'execute') as ok`);
      assert.equal(ok, false, `${role} can run ${fn}`);
    }
    const [{ ok }] = await q(`select has_table_privilege('${role}', 'public.deliveries_due', 'select') as ok`);
    assert.equal(ok, false, `${role} can read deliveries_due`);
  }
});

test("the public can read the announcement and no other setting", async () => {
  await q(`insert into site_settings (key, value) values
    ('announcement', '{"title": "News"}'), ('private_setting', '{"secret": true}')`);

  await db.exec("set role anon");
  const rows = await q("select key from site_settings order by key");
  await db.exec("reset role");

  assert.deepEqual(rows.map(row => row.key), ["announcement"]);
});
