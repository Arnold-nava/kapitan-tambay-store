import { createClient } from "npm:@supabase/supabase-js@2.95.0";
import { getDiscordId } from "../_shared/discord.ts";
import { downloadPath } from "../_shared/downloads.ts";
import { corsHeaders, json } from "../_shared/http.ts";
import { notifyReceipt } from "../_shared/notify.ts";

const DOWNLOAD_SECONDS = 60 * 60;
const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;

const RECEIPT_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

// Same message for a wrong email and a wrong reference, so this endpoint
// cannot be used to find out who is a customer.
const NOT_FOUND =
  "No order matches that email and reference. Check both and try again.";

// Keep in step with zipFileName in apps/server/src/services/messages.js.
function zipFileName(productName: string) {
  const safeName = productName
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[.-]+$/, "");

  return `${safeName || "Kapitan-Tambay-Product"}.zip`;
}

const first = (value: any) => (Array.isArray(value) ? value[0] : value);

function publicStatus(order: any) {
  return order.status === "pending_review" &&
      first(order.payment)?.status === "resubmission_requested"
    ? "receipt_needed"
    : order.status;
}

async function listOrders(admin: any, discordId: string) {
  const { data, error } = await admin
    .from("orders")
    .select(`
      order_reference,
      product_name_snapshot,
      amount_due,
      currency,
      status,
      created_at,
      payment:payments(status)
    `)
    .eq("discord_user_id", discordId)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) throw error;

  return (data ?? []).map((order: any) => ({
    order_reference: order.order_reference,
    product_name: order.product_name_snapshot,
    amount: order.amount_due,
    currency: order.currency,
    status: publicStatus(order),
    created_at: order.created_at,
  }));
}

/** Returns the order only to its buyer: matching key, email or Discord account. */
async function findOrder(
  admin: any,
  email: string,
  key: string,
  discordId: string | null,
  reference: string
) {
  const { data, error } = await admin
    .from("orders")
    .select(`
      id,
      order_reference,
      access_key,
      product_name_snapshot,
      amount_due,
      currency,
      status,
      created_at,
      discord_user_id,
      discord_username,
      customer:customers(email),
      product:products(id, zip_storage_path, card_image_path),
      payment:payments(status, reviewer_note),
      deliveries(channel, status, sent_at, last_error)
    `)
    .eq("order_reference", reference)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  const customerEmail = String(first(data.customer)?.email ?? "").toLowerCase();
  const emailMatches = Boolean(email) && customerEmail === email;
  const discordMatches = Boolean(discordId) && data.discord_user_id === discordId;

  const keyMatches = Boolean(key) && data.access_key === key;

  return keyMatches || emailMatches || discordMatches ? data : null;
}

async function describeOrder(admin: any, order: any) {
  const payment = first(order.payment);
  const product = first(order.product);
  const status = publicStatus(order);

  const zipPath = downloadPath(order.created_at, product);
  let downloadUrl: string | null = null;

  if (order.status === "approved" && zipPath) {
    const { data, error } = await admin.storage
      .from("product-files")
      .createSignedUrl(zipPath, DOWNLOAD_SECONDS, {
        download: zipFileName(order.product_name_snapshot),
      });

    if (error) console.error("Could not sign download:", error.message);
    downloadUrl = data?.signedUrl ?? null;
  }

  return {
    order_reference: order.order_reference,
    order_key: order.access_key,
    product_name: order.product_name_snapshot,
    amount: order.amount_due,
    currency: order.currency,
    status,
    created_at: order.created_at,
    review_note:
      ["receipt_needed", "rejected"].includes(status)
        ? payment?.reviewer_note ?? null
        : null,
    download_url: downloadUrl,
    discord_invite_url: Deno.env.get("DISCORD_INVITE_URL") || null,
    // Internal error text stays private; customers only need the state.
    deliveries: (order.deliveries ?? [])
      .filter((delivery: any) => ["email", "discord"].includes(delivery.channel))
      .map((delivery: any) => ({
      channel: delivery.channel,
      state:
        delivery.status === "pending" &&
          String(delivery.last_error ?? "").startsWith("WAITING_FOR_JOIN")
          ? "waiting_for_join"
          : delivery.status,
      sent_at: delivery.sent_at,
    })),
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return json({ error: "Method not allowed." }, 405);
  }

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!url || !serviceKey) {
    return json({ error: "Server is not configured." }, 500);
  }

  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  let form: FormData;

  try {
    form = await req.formData();
  } catch {
    return json({ error: "Invalid request." }, 400);
  }

  try {
    const discordId = await getDiscordId(admin, req);

    if (form.get("list") === "true") {
      return discordId
        ? json({ orders: await listOrders(admin, discordId) })
        : json({ error: "Connect Discord to see your orders." }, 401);
    }

    const email = String(form.get("email") ?? "").trim().toLowerCase();
    const key = String(form.get("order_key") ?? "").trim();
    const reference = String(form.get("order_reference") ?? "")
      .trim()
      .toUpperCase();

    if ((!email && !key && !discordId) || !/^KT-\d{8}-[0-9A-F]{8}$/.test(reference)) {
      return json({ error: NOT_FOUND }, 404);
    }

    const order = await findOrder(admin, email, key, discordId, reference);
    if (!order) return json({ error: NOT_FOUND }, 404);

    const receipt = form.get("receipt");
    if (receipt === null) {
      return json({ order: await describeOrder(admin, order) });
    }

    if (
      order.status !== "pending_review" ||
      first(order.payment)?.status !== "resubmission_requested"
    ) {
      return json({ error: "A new receipt is not needed for this order." }, 409);
    }

    if (
      !(receipt instanceof File) ||
      !RECEIPT_TYPES[receipt.type] ||
      receipt.size < 1 ||
      receipt.size > MAX_RECEIPT_BYTES
    ) {
      return json({
        error: "Receipt must be JPG, PNG, WEBP, or PDF and no larger than 5 MB.",
      }, 400);
    }

    const path =
      `${order.id}/${crypto.randomUUID()}.${RECEIPT_TYPES[receipt.type]}`;

    const { error: uploadError } = await admin.storage
      .from("payment-receipts")
      .upload(path, receipt, { contentType: receipt.type, upsert: false });

    if (uploadError) throw uploadError;

    const { error: resubmitError } = await admin.rpc(
      "resubmit_payment_receipt",
      {
        p_order_id: order.id,
        p_receipt_path: path,
        p_payment_reference: String(form.get("payment_reference") ?? "")
          .trim()
          .slice(0, 100),
      }
    );

    if (resubmitError) {
      await admin.storage.from("payment-receipts").remove([path]);

      if (resubmitError.message?.includes("not needed")) {
        return json({ error: "A new receipt is not needed for this order." }, 409);
      }

      throw resubmitError;
    }

    const updated = await describeOrder(
      admin,
      await findOrder(admin, email, key, discordId, reference)
    );
    notifyReceipt("New receipt for an existing order", {
      ...updated,
      discord_username: order.discord_username,
      card_image_path: first(order.product)?.card_image_path,
    });

    return json({ order: updated });
  } catch (error) {
    console.error("order-status failed:", error);
    return json({ error: "We could not load your order. Please try again." }, 500);
  }
});
