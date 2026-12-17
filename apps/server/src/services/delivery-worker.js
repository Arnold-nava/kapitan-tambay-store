
import { createClient } from "@supabase/supabase-js";
import nodemailer from "nodemailer";

const POLL_INTERVAL = 10_000;
const BATCH_SIZE = 5;
const MAX_ATTEMPTS = 5;
const SIGNED_URL_SECONDS = 7 * 24 * 60 * 60;

let timer = null;
let running = false;
let stopped = false;

function getConfig() {
  return {
    supabaseUrl: process.env.SUPABASE_URL,
    serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
    smtpHost: process.env.SMTP_HOST || "smtp.gmail.com",
    smtpPort: Number(process.env.SMTP_PORT || 465),
    smtpSecure: process.env.SMTP_SECURE !== "false",
    smtpUser: process.env.SMTP_USER,
    smtpPass: process.env.SMTP_PASS?.replace(/\s/g, ""),
    emailFrom: process.env.EMAIL_FROM || process.env.SMTP_USER,
    discordToken: process.env.DISCORD_BOT_TOKEN,
    discordGuildId: process.env.DISCORD_GUILD_ID,
  };
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function createMailer(config) {
  return nodemailer.createTransport({
    host: config.smtpHost,
    port: config.smtpPort,
    secure: config.smtpSecure,
    auth: {
      user: config.smtpUser,
      pass: config.smtpPass,
    },
    connectionTimeout: 20_000,
    greetingTimeout: 20_000,
    socketTimeout: 30_000,
  });
}

async function loadDeliveryDetails(supabase, delivery) {
  const { data: order, error: orderError } = await supabase
    .from("orders")
    .select(`
      id,
      order_reference,
      customer_id,
      product_id,
      product_name_snapshot,
      status
    `)
    .eq("id", delivery.order_id)
    .single();

  if (orderError) throw orderError;

  if (order.status !== "approved") {
    throw new Error("Order is not approved.");
  }

  const [
    { data: product, error: productError },
    { data: customer, error: customerError },
  ] = await Promise.all([
    supabase
      .from("products")
      .select("name, zip_storage_path, discord_role_id, delivery_note")
      .eq("id", order.product_id)
      .single(),

    supabase
      .from("customers")
      .select("email, discord_user_id, discord_username")
      .eq("id", order.customer_id)
      .single(),
  ]);

  if (productError) throw productError;
  if (customerError) throw customerError;

  return { order, product, customer };
}

/**
 * Email cannot be guaranteed exactly-once through SMTP.
 *
 * Exhaust the automatic retry count BEFORE contacting SMTP.
 * If SMTP accepts the email but the server crashes before saving
 * the success status, the queue will not automatically resend it.
 *
 * Uncertain email results require manual checking.
 */
async function markEmailAttemptStarted(supabase, delivery) {
  const { data, error } = await supabase
    .from("deliveries")
    .update({
      attempt_count: MAX_ATTEMPTS,
      last_error:
        "EMAIL OUTCOME MAY BE UNCERTAIN. Check the recipient inbox and Gmail Sent folder before manually retrying.",
      locked_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", delivery.id)
    .eq("status", "processing")
    .select("id")
    .maybeSingle();

  if (error) throw error;

  if (!data) {
    throw new Error(
      "Could not reserve the email attempt. Email was not sent."
    );
  }
}

async function deliverEmail(supabase, mailer, config, delivery, details) {
  const { order, product, customer } = details;

  if (!delivery.recipient || !customer.email) {
    throw new Error("Customer email is missing.");
  }

  if (!product.zip_storage_path) {
    throw new Error("Product download file is not configured.");
  }

  const { data, error } = await supabase.storage
    .from("product-files")
    .createSignedUrl(product.zip_storage_path, SIGNED_URL_SECONDS);

  if (error) throw error;

  if (!data?.signedUrl) {
    throw new Error("Could not create product download link.");
  }

  const productName = escapeHtml(
    product.name || order.product_name_snapshot
  );

  const orderReference = escapeHtml(order.order_reference);
  const downloadUrl = escapeHtml(data.signedUrl);
  const note = escapeHtml(product.delivery_note || "");

  // Reserve this email attempt before contacting SMTP.
  await markEmailAttemptStarted(supabase, delivery);

  const result = await mailer.sendMail({
    from: config.emailFrom,
    to: delivery.recipient,
    messageId: `<kapitan-delivery-${delivery.id}@${new URL(config.supabaseUrl).hostname}>`,
    headers: {
      "X-Kapitan-Delivery-ID": String(delivery.id),
    },
    subject: `Your Kapitan Tambay order ${order.order_reference} is ready`,
    text: [
      "Thank you for your purchase!",
      `Product: ${product.name || order.product_name_snapshot}`,
      `Order: ${order.order_reference}`,
      `Download: ${data.signedUrl}`,
      product.delivery_note || "",
      "This download link expires in 7 days.",
    ].filter(Boolean).join("\n\n"),
    html: `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto">
        <h2>Your purchase is ready!</h2>
        <p>Thank you for purchasing from Kapitan Tambay.</p>
        <p><strong>Product:</strong> ${productName}</p>
        <p><strong>Order:</strong> ${orderReference}</p>
        <p>
          <a href="${downloadUrl}"
             style="display:inline-block;padding:12px 20px;background:#111;color:#fff;text-decoration:none;border-radius:8px">
            Download your product
          </a>
        </p>
        ${note ? `<p><strong>Instructions:</strong><br>${note}</p>` : ""}
        <p>This download link expires in 7 days.</p>
      </div>
    `,
  });

  return result.messageId || null;
}

async function deliverDiscord(config, delivery, details) {
  const { product, customer } = details;

  if (!delivery.recipient || !customer.discord_user_id) {
    return {
      skipped: true,
      reason: "Customer has no linked Discord account.",
    };
  }

  if (!product.discord_role_id) {
    return {
      skipped: true,
      reason: "No Discord role is configured for this product.",
    };
  }

  if (!config.discordToken || !config.discordGuildId) {
    throw new Error("Discord bot configuration is missing.");
  }

  const url = [
    "https://discord.com/api/v10/guilds",
    config.discordGuildId,
    "members",
    delivery.recipient,
    "roles",
    product.discord_role_id,
  ].join("/");

  const response = await fetch(url, {
    method: "PUT",
    headers: {
      Authorization: `Bot ${config.discordToken}`,
      "Content-Type": "application/json",
    },
    signal: AbortSignal.timeout(20_000),
  });

  if (!response.ok) {
    const responseText = await response.text();

    throw new Error(
      `Discord API error ${response.status}: ${responseText.slice(0, 500)}`
    );
  }

  return { messageId: null };
}

async function markSent(supabase, delivery, messageId) {
  const { data, error } = await supabase
    .from("deliveries")
    .update({
      status: "sent",
      provider_message_id: messageId,
      sent_at: new Date().toISOString(),
      locked_at: null,
      next_attempt_at: null,
      last_error: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", delivery.id)
    .eq("status", "processing")
    .select("id")
    .maybeSingle();

  if (error) throw error;

  if (!data) {
    throw new Error(
      `Could not confirm sent status for delivery ${delivery.id}.`
    );
  }
}

async function markSkipped(supabase, delivery, reason) {
  const { data, error } = await supabase
    .from("deliveries")
    .update({
      status: "skipped",
      last_error: reason,
      locked_at: null,
      next_attempt_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", delivery.id)
    .eq("status", "processing")
    .select("id")
    .maybeSingle();

  if (error) throw error;

  if (!data) {
    console.warn(
      `Delivery ${delivery.id} was not skipped because its status changed.`
    );
  }
}


async function markFailed(supabase, delivery, error) {
  // Read the latest database attempt count.
  // Email attempts may have already been reserved as MAX_ATTEMPTS.
  const { data: current, error: readError } = await supabase
    .from("deliveries")
    .select("attempt_count, status")
    .eq("id", delivery.id)
    .maybeSingle();

  if (readError || !current) {
    console.error(
      `Could not inspect delivery ${delivery.id}. Leaving it for manual review.`,
      readError || error
    );
    return;
  }

  if (current.status !== "processing") {
    console.warn(
      `Delivery ${delivery.id} is no longer processing. No failure update made.`
    );
    return;
  }

  const currentAttempts = Number(current.attempt_count || 0);
  const finalAttempt = currentAttempts >= MAX_ATTEMPTS;

  const delayMinutes = Math.min(
    60,
    2 ** Math.max(1, currentAttempts)
  );

  const nextAttempt = finalAttempt
    ? null
    : new Date(Date.now() + delayMinutes * 60_000).toISOString();

  const { data, error: updateError } = await supabase
    .from("deliveries")
    .update({
      status: "failed",
      last_error: String(error?.message || error).slice(0, 2000),
      next_attempt_at: nextAttempt,
      locked_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", delivery.id)
    .eq("status", "processing")
    .select("id")
    .maybeSingle();

  if (updateError || !data) {
    console.error(
      `Could not update failed delivery ${delivery.id}:`,
      updateError || "Delivery status changed."
    );
    return;
  }

  if (finalAttempt) {
    console.error(
      `Delivery ${delivery.id} reached its maximum attempts. Manual review required.`,
      error
    );
  } else {
    console.error(
      `Delivery ${delivery.id} failed. Retry in ${delayMinutes} minutes.`,
      error
    );
  }
}


async function processDelivery(supabase, mailer, config, delivery) {
  try {
    const details = await loadDeliveryDetails(supabase, delivery);

    let messageId = null;

    if (delivery.channel === "email") {
      messageId = await deliverEmail(
        supabase,
        mailer,
        config,
        delivery,
        details
      );
    } else if (delivery.channel === "discord") {
      const result = await deliverDiscord(config, delivery, details);

      if (result.skipped) {
        await markSkipped(supabase, delivery, result.reason);
        console.log(
          `Delivery ${delivery.id} skipped: ${result.reason}`
        );
        return;
      }
    } else {
      throw new Error(
        `Unsupported delivery channel: ${delivery.channel}`
      );
    }

    await markSent(supabase, delivery, messageId);

    console.log(
      `Delivery ${delivery.id} sent through ${delivery.channel}.`
    );
  } catch (error) {
    await markFailed(supabase, delivery, error);
  }
}

async function processBatch(supabase, mailer, config) {
  if (running || stopped) return;

  running = true;

  try {
    const { data, error } = await supabase.rpc(
      "claim_delivery_batch",
      { p_limit: BATCH_SIZE }
    );

    if (error) throw error;

    for (const delivery of data || []) {
      if (stopped) break;

      await processDelivery(
        supabase,
        mailer,
        config,
        delivery
      );
    }
  } catch (error) {
    console.error("Delivery worker error:", error);
  } finally {
    running = false;
  }
}

export function startDeliveryWorker() {
  if (process.env.DELIVERY_WORKER_ENABLED !== "true") {
    console.log("Delivery worker is disabled.");
    return () => {};
  }

  const config = getConfig();

  const required = [
    "supabaseUrl",
    "serviceKey",
    "smtpUser",
    "smtpPass",
    "emailFrom",
  ];

  const missing = required.filter((key) => !config[key]);

  if (missing.length) {
    console.error(
      "Delivery worker not started. Missing configuration:",
      missing.join(", ")
    );

    return () => {};
  }

  const supabase = createClient(
    config.supabaseUrl,
    config.serviceKey,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    }
  );

  const mailer = createMailer(config);

  stopped = false;

  console.log("Delivery worker started.");

  void processBatch(supabase, mailer, config);

  timer = setInterval(() => {
    void processBatch(supabase, mailer, config);
  }, POLL_INTERVAL);

  return () => {
    stopped = true;

    if (timer) clearInterval(timer);

    timer = null;
    mailer.close();

    console.log("Delivery worker stopped.");
  };
}
