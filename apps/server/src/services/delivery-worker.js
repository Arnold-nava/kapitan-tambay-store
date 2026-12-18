import { Buffer } from "node:buffer";
import process from "node:process";

import { createClient } from "@supabase/supabase-js";
import nodemailer from "nodemailer";

import { getConfig } from "../config.js";
import { sendAlert } from "./alerts.js";
import { createDiscordApi } from "./discord-api.js";
import {
  buildNotice,
  buildOrderEmail,
  buildPurchaseDM,
  pickChannels,
  zipFileName,
} from "./messages.js";

const POLL_INTERVAL = 10_000;
// Small enough to finish within the time limit of the Supabase function.
const BATCH_SIZE = 5;
const MAX_ATTEMPTS = 5;
const SIGNED_URL_SECONDS = 7 * 24 * 60 * 60;
const STALE_LOCK_MS = 15 * 60 * 1000;

// How often to re-check customers who bought before joining the server.
// The bot releases them immediately on join; this covers missed events.
const JOIN_RECHECK_MS = 15 * 60 * 1000;

export const WAITING_PREFIX = "WAITING_FOR_JOIN";
const DM_STARTED = "dm-started";

const status = { enabled: false, startedAt: null, lastPollAt: null };

export function getWorkerStatus(now = Date.now()) {
  const lastSeen = status.lastPollAt ?? status.startedAt;

  return {
    enabled: status.enabled,
    last_poll_at: status.lastPollAt
      ? new Date(status.lastPollAt).toISOString()
      : null,
    healthy: !status.enabled || now - lastSeen < 5 * 60 * 1000,
  };
}

async function updateProcessing(supabase, delivery, changes) {
  const { data, error } = await supabase
    .from("deliveries")
    .update({ ...changes, updated_at: new Date().toISOString() })
    .eq("id", delivery.id)
    .eq("status", "processing")
    .select("id")
    .maybeSingle();

  if (error) throw error;

  if (!data) {
    throw new Error(`Delivery ${delivery.id} is no longer being processed.`);
  }
}

async function loadDeliveryDetails(supabase, delivery) {
  const { data: order, error: orderError } = await supabase
    .from("orders")
    .select("id, order_reference, access_key, customer_id, product_id, product_name_snapshot, amount_due, currency, status, discord_user_id")
    .eq("id", delivery.order_id)
    .single();

  if (orderError) throw orderError;
  if (order.status !== "approved") throw new Error("Order is not approved.");

  const [productResult, customerResult] = await Promise.all([
    supabase
      .from("products")
      .select("name, slug, zip_storage_path, discord_role_id, delivery_note, card_image_path")
      .eq("id", order.product_id)
      .single(),
    supabase
      .from("customers")
      .select("email")
      .eq("id", order.customer_id)
      .single(),
  ]);

  if (productResult.error) throw productResult.error;
  if (customerResult.error) throw customerResult.error;

  return {
    order,
    product: productResult.data,
    customer: customerResult.data,
    productName: order.product_name_snapshot || productResult.data.name,
  };
}

/** Opens this order without signing in. After #, so it stays out of server logs. */
function orderPageUrl({ storeUrl }, order) {
  return storeUrl &&
    `${storeUrl}/order#ref=${order.order_reference}&key=${order.access_key}`;
}

/** What the email and the Discord message both show. */
async function messageDetails({ supabase, config }, details) {
  const { order, product, productName } = details;
  const original =
    product.card_image_path &&
    `${config.supabaseUrl}/storage/v1/object/public/product-images/${encodeURI(product.card_image_path)}`;

  return {
    productName,
    orderReference: order.order_reference,
    downloadUrl: await createDownloadUrl(supabase, details),
    amount: order.amount_due ?? null,
    currency: order.currency,
    // The originals are several MB. The store site serves a small copy.
    imageUrl: config.storeUrl && original
      ? `${config.storeUrl}/_vercel/image?url=${encodeURIComponent(original)}&w=640&q=75`
      : null,
    note: product.delivery_note || "",
    orderPageUrl: orderPageUrl(config, order),
  };
}

/**
 * Travels inside the email, because mail apps can fail to load linked
 * pictures. Returns null on any problem: the order matters more.
 */
async function loadPicture(url, cid) {
  if (!url) return null;

  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    const contentType = response.headers.get("content-type") || "";
    if (!response.ok || !contentType.startsWith("image/")) {
      throw new Error(`HTTP ${response.status} ${contentType}`);
    }

    return {
      filename: `${cid}.${contentType.split("/")[1].split(";")[0]}`,
      content: Buffer.from(await response.arrayBuffer()),
      contentType,
      contentDisposition: "inline",
      cid,
    };
  } catch (error) {
    console.error(`Could not load the ${cid} picture:`, error.message);
    return null;
  }
}

function loadBanner({ storeUrl }) {
  return loadPicture(storeUrl && `${storeUrl}/images/email-banner.jpg`, "banner");
}

/** Channel links are a bonus, so a failure never blocks the delivery. */
async function loadChannels(discord, roleId, member) {
  try {
    return pickChannels(await discord.getChannels(), roleId, member.roles);
  } catch (error) {
    console.error("Could not load the Discord channels:", error.message);
    return undefined;
  }
}

async function createDownloadUrl(supabase, { product, productName }) {
  if (!product.zip_storage_path) {
    throw new Error("Product download file is not configured.");
  }

  const { data, error } = await supabase.storage
    .from("product-files")
    .createSignedUrl(product.zip_storage_path, SIGNED_URL_SECONDS, {
      download: zipFileName(productName),
    });

  if (error) throw error;
  if (!data?.signedUrl) throw new Error("Could not create download link.");

  return data.signedUrl;
}

/** True only when SMTP certainly did not accept the message. */
export function emailWasNotSent(error) {
  return (
    ["EAUTH", "EDNS", "EENVELOPE"].includes(error?.code) ||
    error?.syscall === "connect" ||
    Number(error?.responseCode) >= 400
  );
}

function messageIdDomain(config) {
  const domain = String(config.emailFrom).match(/@([a-z0-9.-]+)/i)?.[1];
  return domain || new URL(config.supabaseUrl).hostname;
}

async function sendEmail({ supabase, mailer, config }, delivery, recipient, message, pictures) {
  // SMTP cannot guarantee exactly-once delivery. Exhaust the retry count
  // before contacting it, so a crash after acceptance never sends twice.
  await updateProcessing(supabase, delivery, {
    attempt_count: MAX_ATTEMPTS,
    last_error:
      "EMAIL OUTCOME MAY BE UNCERTAIN. Check the recipient inbox and Gmail Sent folder before manually retrying.",
    locked_at: new Date().toISOString(),
  });

  try {
    const result = await mailer.sendMail({
      from: config.emailFrom,
      replyTo: config.emailReplyTo,
      to: recipient,
      messageId: `<order-${delivery.id}-${Date.now()}@${messageIdDomain(config)}>`,
      attachments: pictures.filter(Boolean),
      ...message,
    });

    return { messageId: result.messageId || null };
  } catch (error) {
    if (emailWasNotSent(error)) {
      await updateProcessing(supabase, delivery, {
        attempt_count: delivery.attempt_count,
      });
    }

    throw error;
  }
}

async function deliverEmail({ supabase, mailer, config }, delivery, details) {
  const recipient = delivery.recipient || details.customer.email;
  if (!recipient) throw new Error("Customer email is missing.");

  const { order, product } = details;

  const shown = await messageDetails({ supabase, config }, details);
  const [banner, picture] = await Promise.all([
    loadBanner(config),
    loadPicture(shown.imageUrl, "product"),
  ]);

  const message = buildOrderEmail({
    ...shown,
    bannerUrl: banner && "cid:banner",
    imageUrl: picture && "cid:product",
    guideUrl: config.storeUrl && product.slug
      ? `${config.storeUrl}/#product/${encodeURIComponent(product.slug)}`
      : null,
    inviteUrl: config.discordInviteUrl,
    discordLinked: Boolean(order.discord_user_id && product.discord_role_id),
  });

  return sendEmail({ supabase, mailer, config }, delivery, recipient, message, [banner, picture]);
}

async function sendDiscordMessage({ supabase, discord }, delivery, message) {
  // Persisted before sending, so a crash cannot cause a duplicate DM.
  await updateProcessing(supabase, delivery, {
    provider_message_id: DM_STARTED,
  });

  try {
    const dm = await discord.sendDM(delivery.recipient, message);

    return dm.sent
      ? { messageId: dm.messageId }
      : {
          messageId: null,
          note: "The customer does not accept Discord messages.",
        };
  } catch (error) {
    if (error.uncertain) {
      return {
        messageId: DM_STARTED,
        note: `DM outcome uncertain: ${error.message}`.slice(0, 500),
      };
    }

    await updateProcessing(supabase, delivery, { provider_message_id: null });
    throw error;
  }
}

async function deliverDiscord({ supabase, discord, config }, delivery, details) {
  const userId = delivery.recipient;

  if (!userId) {
    return { skipped: "Customer has no linked Discord account." };
  }

  if (!discord) throw new Error("Discord bot configuration is missing.");

  const member = await discord.getMember(userId);
  if (!member) return { waiting: true };

  const roleId = details.product.discord_role_id;

  if (roleId && !member.roles.includes(roleId)) {
    await discord.addRole(userId, roleId);
  }

  // A previous attempt already sent (or may have sent) the DM.
  if (delivery.provider_message_id) {
    return { messageId: delivery.provider_message_id };
  }

  const message = buildPurchaseDM({
    ...(await messageDetails({ supabase, config }, details)),
    channels: await loadChannels(discord, roleId, member),
  });

  return sendDiscordMessage({ supabase, discord }, delivery, message);
}

/** News about an order that is not approved, such as a request for a receipt. */
async function deliverNotice(context, delivery, channel, kind) {
  const { supabase, config, discord } = context;

  const { data: order, error } = await supabase
    .from("orders")
    .select("id, order_reference, access_key, product_name_snapshot, payment:payments(reviewer_note)")
    .eq("id", delivery.order_id)
    .single();

  if (error) throw error;

  const banner = channel === "email" ? await loadBanner(config) : null;
  const notice = buildNotice({
    kind,
    productName: order.product_name_snapshot,
    orderReference: order.order_reference,
    orderPageUrl: orderPageUrl(config, order),
    reason: kind === "received" ? "" : [order.payment].flat()[0]?.reviewer_note || "",
    bannerUrl: banner && "cid:banner",
  });

  if (channel === "email") {
    return sendEmail(context, delivery, delivery.recipient, notice.email, [banner]);
  }

  if (!discord) throw new Error("Discord bot configuration is missing.");
  if (delivery.provider_message_id) return { messageId: delivery.provider_message_id };

  return sendDiscordMessage(context, delivery, notice.dm);
}

const CHANNEL_NAMES = { email: "Email", discord: "Discord message" };

/**
 * Tells the owner that a customer did not get something. Only the order
 * reference: error text can contain the customer's email address.
 */
async function alertFailure({ supabase, config }, delivery) {
  const { data } = await supabase
    .from("orders")
    .select("order_reference")
    .eq("id", delivery.order_id)
    .maybeSingle();

  const [type, notice] = delivery.channel.split(/_(.+)/);
  const what = `${CHANNEL_NAMES[type] || type}${notice ? ` (${notice.replaceAll("_", " ")})` : " with the product"}`;

  await sendAlert(
    config.alertWebhookUrl,
    `Delivery failed: ${what} for ${data?.order_reference || "an order"}. ` +
      `The customer has not received it. Open Insights in admin to check it and send it again` +
      (config.adminUrl ? `: ${config.adminUrl}` : ".")
  );
}

async function markFailed({ supabase, config }, delivery, error) {
  // Email attempts may already be reserved as MAX_ATTEMPTS, so re-read.
  const { data: current, error: readError } = await supabase
    .from("deliveries")
    .select("attempt_count, status")
    .eq("id", delivery.id)
    .maybeSingle();

  if (readError) throw readError;
  if (current?.status !== "processing") return;

  const attempts = Number(current.attempt_count || 0);
  const final = attempts >= MAX_ATTEMPTS;
  const delayMinutes = Math.min(60, 2 ** Math.max(1, attempts));

  await updateProcessing(supabase, delivery, {
    status: "failed",
    last_error: String(error?.message || error).slice(0, 2000),
    next_attempt_at: final
      ? null
      : new Date(Date.now() + delayMinutes * 60_000).toISOString(),
    locked_at: null,
  });

  console.error(
    `Delivery ${delivery.id} (${delivery.channel}) failed. ` +
      (final ? "Manual review required." : `Retry in ${delayMinutes} minutes.`),
    error?.message || error
  );

  if (final) await alertFailure({ supabase, config }, delivery);
}

export async function processDelivery(context, delivery) {
  const { supabase } = context;

  // "email" and "discord" deliver the product. "email_rejected" is a notice.
  const [, channel, notice] = delivery.channel.match(/^([a-z]+)_(.+)$/) || [];

  try {
    let result;
    if (notice) {
      result = await deliverNotice(context, delivery, channel, notice);
    } else if (delivery.channel === "email") {
      result = await deliverEmail(context, delivery, await loadDeliveryDetails(supabase, delivery));
    } else if (delivery.channel === "discord") {
      result = await deliverDiscord(context, delivery, await loadDeliveryDetails(supabase, delivery));
    } else {
      throw new Error(`Unsupported delivery channel: ${delivery.channel}`);
    }

    if (result.waiting) {
      // Not a failure: reset the attempts so waiting never exhausts them.
      await updateProcessing(supabase, delivery, {
        status: "pending",
        attempt_count: 0,
        locked_at: null,
        next_attempt_at: new Date(Date.now() + JOIN_RECHECK_MS).toISOString(),
        last_error: `${WAITING_PREFIX}: Customer has not joined the Discord server yet.`,
      });
      return;
    }

    await updateProcessing(supabase, delivery, {
      status: result.skipped ? "skipped" : "sent",
      provider_message_id: result.messageId ?? null,
      sent_at: result.skipped ? null : new Date().toISOString(),
      locked_at: null,
      next_attempt_at: null,
      last_error: result.skipped || result.note || null,
    });

    console.log(
      `Delivery ${delivery.id} (${delivery.channel}): ${result.skipped ? "skipped" : "sent"}.`
    );
  } catch (error) {
    try {
      await markFailed(context, delivery, error);
    } catch (updateError) {
      console.error(
        `Could not record failure of delivery ${delivery.id}:`,
        updateError.message,
        "Original error:",
        error.message
      );
    }
  }
}

/** Jobs that crashed on their last attempt are never claimed again. */
async function failAbandonedDeliveries({ supabase, config }) {
  const { data, error } = await supabase
    .from("deliveries")
    .select("id, order_id, channel, last_error")
    .eq("status", "processing")
    .gte("attempt_count", MAX_ATTEMPTS)
    .lt("locked_at", new Date(Date.now() - STALE_LOCK_MS).toISOString());

  if (error) throw error;

  for (const delivery of data || []) {
    const reason =
      delivery.last_error || "Worker stopped during the final attempt.";

    await updateProcessing(supabase, delivery, {
      status: "failed",
      locked_at: null,
      next_attempt_at: null,
      last_error: reason,
    });

    await alertFailure({ supabase, config }, delivery);
  }
}

export async function processBatch(context, shouldStop = () => false) {
  const { supabase } = context;

  await failAbandonedDeliveries(context);

  const { data, error } = await supabase.rpc("claim_delivery_batch", {
    p_limit: BATCH_SIZE,
  });

  if (error) throw error;

  for (const delivery of data || []) {
    if (shouldStop()) break;
    await processDelivery(context, delivery);
  }
}

/** Returns { context }, or { missing } when settings are missing. */
export function createDeliveryContext() {
  const config = getConfig();
  const missing = [
    "supabaseUrl",
    "serviceKey",
    "smtpUser",
    "smtpPass",
    "emailFrom",
  ].filter((key) => !config[key]);

  if (missing.length) return { missing };

  const supabase = createClient(config.supabaseUrl, config.serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const mailer = nodemailer.createTransport({
    host: config.smtpHost,
    port: config.smtpPort,
    secure: config.smtpSecure,
    auth: { user: config.smtpUser, pass: config.smtpPass },
    connectionTimeout: 20_000,
    greetingTimeout: 20_000,
    socketTimeout: 30_000,
  });

  const discord =
    config.discordToken && config.discordGuildId
      ? createDiscordApi({
          token: config.discordToken,
          guildId: config.discordGuildId,
        })
      : null;

  return { context: { supabase, mailer, config, discord } };
}

/**
 * Returns an async stop function that waits for the current batch.
 * The bot is passed in, so the Supabase function does not load discord.js.
 */
export function startDeliveryWorker(startDiscordBot) {
  if (process.env.DELIVERY_WORKER_ENABLED !== "true") {
    console.log("Delivery worker is disabled.");
    return async () => {};
  }

  const { context, missing } = createDeliveryContext();

  if (!context) {
    console.error(
      "Delivery worker not started. Missing configuration:",
      missing.join(", ")
    );
    return async () => {};
  }

  const { supabase, mailer, config, discord } = context;

  let current = null;
  let stopped = false;

  const tick = () => {
    if (current || stopped) return;

    current = processBatch(context, () => stopped)
      .then(() => {
        status.lastPollAt = Date.now();
      })
      .catch((error) => {
        console.error("Delivery worker error:", error.message || error);
      })
      .finally(() => {
        current = null;
      });
  };

  status.enabled = true;
  status.startedAt = Date.now();

  tick();
  const timer = setInterval(tick, POLL_INTERVAL);

  const stopBot = discord
    ? startDiscordBot({ config, supabase, discord, onReleased: tick })
    : async () => {};

  console.log("Delivery worker started.");

  return async () => {
    stopped = true;
    clearInterval(timer);
    await stopBot();
    await current;
    mailer.close();
    console.log("Delivery worker stopped.");
  };
}
