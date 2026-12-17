
import { createClient } from "@supabase/supabase-js";
import nodemailer from "nodemailer";

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY;

const GMAIL_USER = process.env.GMAIL_USER;
const GMAIL_APP_PASSWORD = process.env.GMAIL_APP_PASSWORD;

const DISCORD_BOT_TOKEN = process.env.DISCORD_BOT_TOKEN;
const DISCORD_GUILD_ID = process.env.DISCORD_GUILD_ID;

const FILE_BUCKET =
  process.env.PRODUCT_FILES_BUCKET || "product-files";

const MAX_ATTEMPTS = 5;
const POLL_INTERVAL = 15000;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  throw new Error("Missing Supabase server environment variables.");
}

const supabase = createClient(
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  }
);

const transporter =
  GMAIL_USER && GMAIL_APP_PASSWORD
    ? nodemailer.createTransport({
        service: "gmail",
        auth: {
          user: GMAIL_USER,
          pass: GMAIL_APP_PASSWORD,
        },
      })
    : null;

let isRunning = false;
let interval = null;

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;",
    };

    return entities[character];
  });
}

async function getOrderDetails(delivery) {
  const { data: order, error: orderError } = await supabase
    .from("orders")
    .select(`
      id,
      order_reference,
      product_name_snapshot,
      product_slug_snapshot,
      customer_id,
      product_id,
      status
    `)
    .eq("id", delivery.order_id)
    .single();

  if (orderError) throw orderError;

  if (order.status !== "approved") {
    throw new Error("Order is not approved.");
  }

  const [customerResult, productResult] = await Promise.all([
    supabase
      .from("customers")
      .select("id,email,discord_user_id,discord_username")
      .eq("id", order.customer_id)
      .single(),

    supabase
      .from("products")
      .select(`
        id,
        name,
        zip_storage_path,
        discord_role_id,
        delivery_note
      `)
      .eq("id", order.product_id)
      .single(),
  ]);

  if (customerResult.error) throw customerResult.error;
  if (productResult.error) throw productResult.error;

  return {
    order,
    customer: customerResult.data,
    product: productResult.data,
  };
}

async function sendEmail(delivery, details) {
  if (!transporter) {
    throw new Error("Gmail SMTP is not configured.");
  }

  const { order, customer, product } = details;

  const recipient = delivery.recipient || customer.email;

  if (!recipient) {
    throw new Error("Customer email is missing.");
  }

  if (!product.zip_storage_path) {
    throw new Error("Product download file is not configured.");
  }

  const { data: signedFile, error: storageError } =
    await supabase.storage
      .from(FILE_BUCKET)
      .createSignedUrl(product.zip_storage_path, 60 * 60 * 24 * 7);

  if (storageError) throw storageError;

  const productName = order.product_name_snapshot;
  const downloadUrl = signedFile.signedUrl;
  const note = product.delivery_note || "";

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto">
      <h2>Payment approved!</h2>

      <p>Your payment has been verified.</p>

      <p>
        <strong>Order:</strong>
        ${escapeHtml(order.order_reference)}
      </p>

      <p>
        <strong>Product:</strong>
        ${escapeHtml(productName)}
      </p>

      <p>
        <a href="${escapeHtml(downloadUrl)}"
           style="display:inline-block;padding:12px 20px;
           background:#111;color:white;text-decoration:none;
           border-radius:6px">
          Download your product
        </a>
      </p>

      ${
        note
          ? `<p><strong>Instructions:</strong><br>
             ${escapeHtml(note).replace(/\n/g, "<br>")}</p>`
          : ""
      }

      <p>This download link expires in seven days.</p>

      <p>Thank you for supporting Kapitan Tambay Store!</p>
    </div>
  `;

  const result = await transporter.sendMail({
    from: `"${process.env.DELIVERY_FROM_NAME || "Kapitan Tambay Store"}" <${process.env.DELIVERY_FROM_EMAIL || GMAIL_USER}>`,
    to: recipient,
    subject: `Your ${productName} download is ready`,
    html,
    text: [
      "Your payment has been approved.",
      `Order: ${order.order_reference}`,
      `Product: ${productName}`,
      `Download: ${downloadUrl}`,
      note,
    ].filter(Boolean).join("\n\n"),
  });

  return result.messageId;
}

async function assignDiscordRole(delivery, details) {
  const { product } = details;

  const discordUserId = delivery.recipient;

  if (!discordUserId) {
    throw new Error("Discord user ID is missing.");
  }

  if (!product.discord_role_id) {
    return {
      skipped: true,
      reason: "No Discord role configured for this product.",
    };
  }

  if (!DISCORD_BOT_TOKEN || !DISCORD_GUILD_ID) {
    throw new Error("Discord bot environment variables are missing.");
  }

  const url =
    `https://discord.com/api/v10/guilds/${DISCORD_GUILD_ID}` +
    `/members/${discordUserId}/roles/${product.discord_role_id}`;

  const response = await fetch(url, {
    method: "PUT",
    headers: {
      Authorization: `Bot ${DISCORD_BOT_TOKEN}`,
      "X-Audit-Log-Reason": "Approved Kapitan Tambay Store order",
    },
  });

  if (!response.ok) {
    const responseText = await response.text();

    throw new Error(
      `Discord role assignment failed (${response.status}): ` +
      responseText.slice(0, 500)
    );
  }

  return {
    messageId: null,
    skipped: false,
  };
}

async function completeDelivery(delivery, result = {}) {
  const update = {
    status: result.skipped ? "skipped" : "sent",
    provider_message_id: result.messageId || null,
    sent_at: result.skipped ? null : new Date().toISOString(),
    locked_at: null,
    next_attempt_at: null,
    last_error: result.reason || null,
    updated_at: new Date().toISOString(),
  };

  const { error } = await supabase
    .from("deliveries")
    .update(update)
    .eq("id", delivery.id)
    .eq("status", "processing");

  if (error) throw error;
}

async function failDelivery(delivery, error) {
  const attempts = delivery.attempt_count;
  const retryDelays = [1, 5, 15, 60];

  const canRetry = attempts < MAX_ATTEMPTS;

  const nextAttempt = canRetry
    ? new Date(
        Date.now() +
        retryDelays[Math.min(attempts - 1, retryDelays.length - 1)] *
          60 * 1000
      ).toISOString()
    : null;

  const { error: updateError } = await supabase
    .from("deliveries")
    .update({
      status: "failed",
      locked_at: null,
      next_attempt_at: nextAttempt,
      last_error: String(error.message || error).slice(0, 2000),
      updated_at: new Date().toISOString(),
    })
    .eq("id", delivery.id)
    .eq("status", "processing");

  if (updateError) {
    console.error(
      "Could not update failed delivery:",
      delivery.id,
      updateError.message
    );
  }

  console.error(
    `Delivery ${delivery.id} failed. Attempt ${attempts}/${MAX_ATTEMPTS}:`,
    error.message || error
  );
}

async function processDelivery(delivery) {
  try {
    const details = await getOrderDetails(delivery);

    let result;

    if (delivery.channel === "email") {
      const messageId = await sendEmail(delivery, details);

      result = { messageId };
    } else if (delivery.channel === "discord") {
      result = await assignDiscordRole(delivery, details);
    } else {
      throw new Error(`Unsupported channel: ${delivery.channel}`);
    }

    await completeDelivery(delivery, result);

    console.log(
      `Delivery ${delivery.id} completed: ${result.skipped ? "skipped" : "sent"}`
    );
  } catch (error) {
    await failDelivery(delivery, error);
  }
}

async function processBatch() {
  // Permanently failed jobs must not stay locked after a worker crash.
  const staleTime = new Date(Date.now() - 15 * 60 * 1000).toISOString();

  const { error: staleError } = await supabase
    .from("deliveries")
    .update({
      status: "failed",
      locked_at: null,
      next_attempt_at: null,
      last_error: "Worker lease expired after maximum attempts.",
      updated_at: new Date().toISOString(),
    })
    .eq("status", "processing")
    .gte("attempt_count", MAX_ATTEMPTS)
    .lt("locked_at", staleTime);

  if (staleError) throw staleError;

  const { data, error } = await supabase.rpc(
    "claim_delivery_batch",
    { p_limit: 10 }
  );

  if (error) throw error;

  if (!data?.length) return;

  // Process claimed jobs concurrently.
  await Promise.all(data.map(processDelivery));
}

export function startDeliveryWorker() {
  if (interval) return;

  console.log("Delivery worker started.");

  const tick = async () => {
    if (isRunning) return;

    isRunning = true;

    try {
      await processBatch();
    } catch (error) {
      console.error("Delivery worker error:", error.message || error);
    } finally {
      isRunning = false;
    }
  };

  tick();

  interval = setInterval(tick, POLL_INTERVAL);
}

export function stopDeliveryWorker() {
  if (interval) {
    clearInterval(interval);
    interval = null;
  }

  console.log("Delivery worker stopped.");
}
