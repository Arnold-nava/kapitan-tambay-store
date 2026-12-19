
import { createClient } from "npm:@supabase/supabase-js@2.95.0";
import { notifySale } from "../_shared/notify.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (!["GET", "POST"].includes(req.method)) {
    return json({ error: "Method not allowed." }, 405);
  }

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!url || !serviceKey) {
    return json({ error: "Server is not configured." }, 500);
  }

  const authorization = req.headers.get("Authorization") ?? "";
  const token = authorization.startsWith("Bearer ")
    ? authorization.slice(7)
    : "";

  if (!token) {
    return json({ error: "Sign in as an administrator." }, 401);
  }

  const admin = createClient(url, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  try {
    const { data: authData, error: authError } =
      await admin.auth.getUser(token);

    const user = authData?.user;

    if (authError || !user) {
      return json({
        error: "Your session is invalid. Please sign in again.",
      }, 401);
    }

    if (user.app_metadata?.role !== "admin") {
      return json({
        error: "Administrator access required.",
      }, 403);
    }

    if (req.method === "GET") {
      // Orders waiting for review always show, however old they are.
      const list = (waiting: boolean) => {
        const query = admin.from("orders").select(`
            id,
            order_reference,
            product_name_snapshot,
            product_slug_snapshot,
            amount_due,
            currency,
            status,
            created_at,
            discord_username,
            customer:customers(email),
            payment:payments(
              id,
              method,
              payment_reference,
              receipt_storage_path,
              status,
              submitted_at
            )
          `);
        return (waiting ? query.eq("status", "pending_review") : query)
          .order("created_at", { ascending: false })
          .limit(waiting ? 500 : 100);
      };

      const [waiting, recent] = await Promise.all([list(true), list(false)]);
      if (waiting.error) throw waiting.error;
      if (recent.error) throw recent.error;

      const seen = new Set();
      const orders = [...(waiting.data ?? []), ...(recent.data ?? [])]
        .filter((order: any) => !seen.has(order.id) && seen.add(order.id))
        .sort((a: any, b: any) => b.created_at.localeCompare(a.created_at));

      const result = await Promise.all(
        (orders ?? []).map(async (order: any) => {
          const payment = Array.isArray(order.payment)
            ? order.payment[0]
            : order.payment;

          let receiptUrl: string | null = null;

          if (payment?.receipt_storage_path) {
            const { data, error: signedUrlError } =
              await admin.storage
                .from("payment-receipts")
                .createSignedUrl(
                  payment.receipt_storage_path,
                  300
                );

            if (!signedUrlError) {
              receiptUrl = data?.signedUrl ?? null;
            }
          }

          return {
            ...order,
            payment: payment
              ? {
                  ...payment,
                  receipt_url: receiptUrl,
                }
              : null,
          };
        })
      );

      return json({ orders: result });
    }

    let body: any;

    try {
      body = await req.json();
    } catch {
      return json({ error: "Invalid request body." }, 400);
    }

    const orderId = String(body.order_id ?? "");
    const action = String(body.action ?? "");
    const note = String(body.note ?? "").trim().slice(0, 1000);

    if (!/^[0-9a-f-]{36}$/i.test(orderId)) {
      return json({ error: "Invalid order." }, 400);
    }

    if (
      ![
        "verified",
        "rejected",
        "resubmission_requested",
      ].includes(action)
    ) {
      return json({ error: "Invalid review action." }, 400);
    }

    const { data, error } = await admin.rpc(
      "admin_review_order",
      {
        p_order_id: orderId,
        p_action: action,
        p_note: note,
        p_actor: user.id,
      }
    );

    if (error) {
      const message = error.message || "";

      if (message.includes("not found")) {
        return json({ error: "Order not found." }, 404);
      }

      if (
        message.includes("already been reviewed") ||
        message.includes("No pending payment")
      ) {
        return json({ error: message }, 409);
      }

      if (message.includes("Invalid review action")) {
        return json({ error: message }, 400);
      }

      throw error;
    }

    if (action === "verified") {
      const { data: sale, error: saleError } = await admin
        .from("orders")
        .select("product_name_snapshot, amount_due, currency, product:products(card_image_path)")
        .eq("id", orderId)
        .single();

      // The payment is already approved, so a missing log message must not fail it.
      if (saleError) {
        console.error("Sales log lookup failed:", saleError.message);
      } else {
        notifySale({
          product_name: sale.product_name_snapshot,
          amount: sale.amount_due,
          currency: sale.currency,
          card_image_path: (sale.product as any)?.card_image_path,
        });
      }
    }

    return json(data);
  } catch (error) {
    console.error("admin-orders failed:", error);

    return json({
      error: "The admin request could not be completed.",
    }, 500);
  }
});
