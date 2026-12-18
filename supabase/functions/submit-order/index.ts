
import { createClient } from "npm:@supabase/supabase-js@2.95.0";
import { notifyReceipt } from "../_shared/notify.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;
const TERMS_VERSION = "checkout-terms-v1";
const PRIVACY_VERSION = "privacy-v1";

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return json({ error: "Method not allowed." }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const anonKey =
    Deno.env.get("SUPABASE_ANON_KEY") ||
    Deno.env.get("SUPABASE_PUBLISHABLE_KEY");

  if (!supabaseUrl || !serviceKey || !anonKey) {
    return json({ error: "Server is not configured." }, 500);
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  let uploadedPath: string | null = null;
  let orderId: string | null = null;

  try {
    const form = await req.formData();

    const email = String(form.get("email") ?? "")
      .trim()
      .toLowerCase();

    const productSlug = String(form.get("product_slug") ?? "").trim();
    const methodId = String(form.get("payment_method") ?? "").trim();

    const acceptedTerms = form.get("accepted_terms") === "true";
    const acceptedPrivacy = form.get("accepted_privacy") === "true";

    const paymentReference = String(
      form.get("payment_reference") ?? ""
    ).trim().slice(0, 100);

    const receipt = form.get("receipt");

    // Verify Discord directly with Supabase Auth.
    // Never trust a Discord username or ID sent by the browser.
    let discordUserId: string | null = null;
    let discordUsername: string | null = null;

    const authorization = req.headers.get("Authorization") || "";
    const accessToken = authorization.startsWith("Bearer ")
      ? authorization.slice(7)
      : "";

    if (accessToken) {
      const authClient = createClient(supabaseUrl, anonKey, {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      });

      const { data: authData, error: authError } =
        await authClient.auth.getUser(accessToken);

      if (authError || !authData.user) {
        return json({ error: "Your Discord session is invalid. Please sign in again." }, 401);
      }

      const user = authData.user;
      const identities = user.identities || [];

      const discordIdentity = identities.find(
        (identity) => identity.provider === "discord"
      );

      const isDiscord =
        user.app_metadata?.provider === "discord" ||
        Boolean(discordIdentity);

      if (!isDiscord) {
        return json({ error: "Please sign in using Discord." }, 403);
      }

      const metadata = discordIdentity?.identity_data || {};
      const userMetadata = user.user_metadata || {};

      discordUserId = String(
        metadata.provider_id ||
        metadata.sub ||
        userMetadata.provider_id ||
        userMetadata.sub ||
        ""
      ).trim();

      discordUsername = String(
        metadata.username ||
        metadata.user_name ||
        userMetadata.user_name ||
        userMetadata.username ||
        userMetadata.full_name ||
        userMetadata.name ||
        ""
      ).trim().slice(0, 80);

      if (!discordUserId) {
        return json({
          error: "Could not verify your Discord account. Please reconnect Discord.",
        }, 400);
      }
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      return json({ error: "Enter a valid email address." }, 400);
    }

    if (!/^[a-z0-9-]{2,80}$/.test(productSlug)) {
      return json({ error: "Invalid product." }, 400);
    }

    if (!methodId || methodId.length > 100) {
      return json({ error: "Choose a payment method." }, 400);
    }

    if (!acceptedTerms || !acceptedPrivacy) {
      return json({
        error: "You must accept the Terms and Privacy Notice.",
      }, 400);
    }

    if (!(receipt instanceof File)) {
      return json({ error: "Upload your payment receipt." }, 400);
    }

    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
      "application/pdf",
    ];

    if (
      !allowedTypes.includes(receipt.type) ||
      receipt.size < 1 ||
      receipt.size > MAX_RECEIPT_BYTES
    ) {
      return json({
        error: "Receipt must be JPG, PNG, WEBP, or PDF and no larger than 5 MB.",
      }, 400);
    }

    // Confirm payment method from server-side settings.
    const { data: settings, error: settingsError } = await admin
      .from("site_settings")
      .select("value")
      .eq("key", "payment_methods")
      .maybeSingle();

    if (settingsError) throw settingsError;

    const configuredMethods = Array.isArray(settings?.value)
      ? settings.value
      : [];

    const selectedMethod = configuredMethods.find(
      (item: any) => item.id === methodId && item.enabled === true
    );

    if (!selectedMethod) {
      return json({
        error: "This payment method is no longer available. Refresh checkout.",
      }, 400);
    }

    const paymentSnapshot = {
      id: selectedMethod.id,
      name: String(selectedMethod.name || ""),
      account_name: String(selectedMethod.account_name || ""),
      account_number: String(selectedMethod.account_number || ""),
      instructions: String(selectedMethod.instructions || ""),
      qr_path: selectedMethod.qr_path || null,
    };

    // The browser makes the key before sending, so a retry after a lost
    // connection or a reload returns the first order.
    const orderKey = String(form.get("order_key") ?? "");
    const hasKey =
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(orderKey);

    if (hasKey) {
      const { data: saved, error: savedError } = await admin
        .from("orders")
        .select("order_reference")
        .eq("access_key", orderKey)
        .maybeSingle();

      if (savedError) throw savedError;

      if (saved) {
        return json({
          success: true,
          order_reference: saved.order_reference,
          order_key: orderKey,
        });
      }
    }

    const { data: allowed, error: limitError } = await admin.rpc(
      "allow_checkout",
      {
        // Set by Supabase's network. Unlike x-forwarded-for, it can't be faked.
        p_ip: req.headers.get("cf-connecting-ip"),
        p_email: email,
      }
    );

    if (limitError) throw limitError;

    if (!allowed) {
      return json({
        error: "We've received too many orders from you, so this one was not sent. If you already paid, keep your receipt and message us on Discord or Facebook. You don't need to pay again.",
      }, 429);
    }

    // Verify the product and price from the database.
    const { data: product, error: productError } = await admin
      .from("products")
      .select("id, slug, name, price, discount_price, currency, is_active, card_image_path")
      .eq("slug", productSlug)
      .eq("is_active", true)
      .maybeSingle();

    if (productError) throw productError;

    if (!product || product.price == null) {
      return json({ error: "This product is unavailable." }, 404);
    }

    // Only for a verified Discord account. Saying this for a typed email
    // would reveal who is a customer.
    if (discordUserId) {
      const { data: open, error: openError } = await admin
        .from("orders")
        .select("order_reference, access_key, payment:payments(status)")
        .eq("discord_user_id", discordUserId)
        .eq("product_id", product.id)
        .eq("status", "pending_review")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (openError) throw openError;

      if (open) {
        const payment: any = [open.payment].flat()[0];

        return json({
          error: "You already have an open order for this product.",
          open_order: {
            order_reference: open.order_reference,
            order_key: open.access_key,
            status: payment?.status === "resubmission_requested"
              ? "receipt_needed"
              : "pending_review",
          },
        }, 409);
      }
    }

    // Find the customer by checkout email.
    const { data: existingCustomer, error: customerLookupError } =
      await admin
        .from("customers")
        .select("id")
        .eq("email", email)
        .maybeSingle();

    if (customerLookupError) throw customerLookupError;

    let customerId: string;

    if (existingCustomer) {
      customerId = existingCustomer.id;
    } else {
      const { data: customer, error } = await admin
        .from("customers")
        .insert({ email })
        .select("id")
        .single();

      if (error) throw error;

      customerId = customer.id;
    }

    // Create the pending order.
    const now = new Date();
    const datePart = now.toISOString().slice(0, 10).replaceAll("-", "");
    const randomPart = crypto.randomUUID()
      .replaceAll("-", "")
      .slice(0, 8)
      .toUpperCase();

    const orderReference = `KT-${datePart}-${randomPart}`;

    const { data: order, error: orderError } = await admin
      .from("orders")
      .insert({
        ...(hasKey && { access_key: orderKey }),
        order_reference: orderReference,
        customer_id: customerId,
        product_id: product.id,
        product_name_snapshot: product.name,
        product_slug_snapshot: product.slug,
        amount_due: product.discount_price ?? product.price,
        currency: product.currency,
        status: "pending_review",
        // Stored per order: the email is unverified, so it must not decide
        // which Discord account receives the role and download.
        discord_user_id: discordUserId,
        discord_username: discordUsername,
        terms_version: TERMS_VERSION,
        privacy_version: PRIVACY_VERSION,
        accepted_at: now.toISOString(),
      })
      .select("id, access_key")
      .single();

    if (orderError) throw orderError;

    orderId = order.id;

    const extensionByType: Record<string, string> = {
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/webp": "webp",
      "application/pdf": "pdf",
    };

    const receiptPath =
      `${order.id}/${crypto.randomUUID()}.${extensionByType[receipt.type]}`;

    const { error: uploadError } = await admin.storage
      .from("payment-receipts")
      .upload(receiptPath, receipt, {
        contentType: receipt.type,
        upsert: false,
      });

    if (uploadError) throw uploadError;

    uploadedPath = receiptPath;

    const { error: paymentError } = await admin
  .from("payments")
  .insert({
    order_id: order.id,
    method: String(selectedMethod.name || "").trim().toLowerCase(),
    payment_method_snapshot: paymentSnapshot,
    receipt_storage_path: receiptPath,
    payment_reference: paymentReference || null,
    status: "pending",
  });

    if (paymentError) throw paymentError;

    await admin.from("order_logs").insert({
      order_id: order.id,
      actor_type: "system",
      action: "order_submitted",
      details: {
        payment_method: paymentSnapshot.name,
        payment_method_id: methodId,
        receipt_uploaded: true,
        discord_connected: Boolean(discordUserId),
      },
    });

    notifyReceipt("New order", {
      order_reference: orderReference,
      product_name: product.name,
      amount: product.discount_price ?? product.price,
      currency: product.currency,
      payment_method: paymentSnapshot.name,
      discord_username: discordUsername,
      card_image_path: product.card_image_path,
    });

    return json({
      success: true,
      order_reference: orderReference,
      order_key: order.access_key,
      status: "pending_review",
      message: "Your order was submitted. Keep your order reference while payment is reviewed.",
    }, 201);

  } catch (error) {
    if (uploadedPath) {
      await admin.storage
        .from("payment-receipts")
        .remove([uploadedPath]);
    }

    if (orderId) {
      await admin.from("payments").delete().eq("order_id", orderId);
      await admin.from("order_logs").delete().eq("order_id", orderId);
      await admin.from("orders").delete().eq("id", orderId);
    }

    console.error("submit-order failed:", error);

    return json({
      error: "We could not submit your order. Please check your details and try again.",
    }, 500);
  }
});
