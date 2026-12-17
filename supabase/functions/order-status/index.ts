import { createClient } from "npm:@supabase/supabase-js@2.95.0";
import { corsHeaders, json } from "../_shared/http.ts";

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

async function findOrder(admin: any, email: string, reference: string) {
  const { data, error } = await admin
    .from("orders")
    .select(`
      id,
      order_reference,
      product_name_snapshot,
      amount_due,
      currency,
      status,
      created_at,
      customer:customers(email),
      product:products(zip_storage_path),
      payment:payments(status, reviewer_note),
      deliveries(channel, status, sent_at, last_error)
    `)
    .eq("order_reference", reference)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  const customerEmail = String(first(data.customer)?.email ?? "").toLowerCase();
  return customerEmail === email ? data : null;
}

async function describeOrder(admin: any, order: any) {
  const payment = first(order.payment);
  const product = first(order.product);
  const needsReceipt =
    order.status === "pending_review" &&
    payment?.status === "resubmission_requested";

  let downloadUrl: string | null = null;

  if (order.status === "approved" && product?.zip_storage_path) {
    const { data, error } = await admin.storage
      .from("product-files")
      .createSignedUrl(product.zip_storage_path, DOWNLOAD_SECONDS, {
        download: zipFileName(order.product_name_snapshot),
      });

    if (error) console.error("Could not sign download:", error.message);
    downloadUrl = data?.signedUrl ?? null;
  }

  return {
    order_reference: order.order_reference,
    product_name: order.product_name_snapshot,
    amount: order.amount_due,
    currency: order.currency,
    status: needsReceipt ? "receipt_needed" : order.status,
    created_at: order.created_at,
    review_note:
      needsReceipt || order.status === "rejected"
        ? payment?.reviewer_note ?? null
        : null,
    download_url: downloadUrl,
    discord_invite_url: Deno.env.get("DISCORD_INVITE_URL") || null,
    // Internal error text stays private; customers only need the state.
    deliveries: (order.deliveries ?? []).map((delivery: any) => ({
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
    const email = String(form.get("email") ?? "").trim().toLowerCase();
    const reference = String(form.get("order_reference") ?? "")
      .trim()
      .toUpperCase();

    if (!email || !/^KT-\d{8}-[0-9A-F]{8}$/.test(reference)) {
      return json({ error: NOT_FOUND }, 404);
    }

    const order = await findOrder(admin, email, reference);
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

    const updated = await findOrder(admin, email, reference);
    return json({ order: await describeOrder(admin, updated) });
  } catch (error) {
    console.error("order-status failed:", error);
    return json({ error: "We could not load your order. Please try again." }, 500);
  }
});
