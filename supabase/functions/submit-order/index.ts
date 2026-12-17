
import { createClient } from "npm:@supabase/supabase-js@2.95.0";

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

    // Verify the product and price from the database.
    const { data: product, error: productError } = await admin
      .from("products")
      .select("id, slug, name, price, discount_price, currency, is_active")
      .eq("slug", productSlug)
      .eq("is_active", true)
      .maybeSingle();

    if (productError) throw productError;

    if (!product || product.price == null) {
      return json({ error: "This product is unavailable." }, 404);
    }

    // Find the customer by checkout email.
    const { data: existingCustomer, error: customerLookupError } =
      await admin
        .from("customers")
        .select("id, discord_user_id")
        .ilike("email", email)
        .maybeSingle();

    if (customerLookupError) throw customerLookupError;

    // Make sure this Discord account isn't attached to another customer.
    if (discordUserId) {
      const { data: discordCustomer, error: discordLookupError } =
        await admin
          .from("customers")
          .select("id")
          .eq("discord_user_id", discordUserId)
          .maybeSingle();

      if (discordLookupError) throw discordLookupError;

      if (
        discordCustomer &&
        discordCustomer.id !== existingCustomer?.id
      ) {
        return json({
          error: "This Discord account is already associated with another customer email.",
        }, 409);
      }

      if (
        existingCustomer?.discord_user_id &&
        existingCustomer.discord_user_id !== discordUserId
      ) {
        return json({
          error: "This email is already associated with a different Discord account.",
        }, 409);
      }
    }

    let customerId: string;

    if (existingCustomer) {
      customerId = existingCustomer.id;

      if (discordUserId) {
        const { error } = await admin
          .from("customers")
          .update({
            discord_user_id: discordUserId,
            discord_username: discordUsername,
          })
          .eq("id", customerId);

        if (error) throw error;
      }
    } else {
      const { data: customer, error } = await admin
        .from("customers")
        .insert({
          email,
          discord_user_id: discordUserId,
          discord_username: discordUsername,
        })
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
        order_reference: orderReference,
        customer_id: customerId,
        product_id: product.id,
        product_name_snapshot: product.name,
        product_slug_snapshot: product.slug,
        amount_due: product.discount_price ?? product.price,
        currency: product.currency,
        status: "pending_review",
        terms_version: TERMS_VERSION,
        privacy_version: PRIVACY_VERSION,
        accepted_at: now.toISOString(),
      })
      .select("id")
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

    return json({
      success: true,
      order_reference: orderReference,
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
