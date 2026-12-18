import { createClient } from "npm:@supabase/supabase-js@2.95.0";
import { corsHeaders, json } from "../_shared/http.ts";

const LIST_LIMIT = 200;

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

  if (!token) return json({ error: "Sign in as an administrator." }, 401);

  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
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
      return json({ error: "Administrator access required." }, 403);
    }

    if (req.method === "POST") {
      const body = await req.json().catch(() => ({}));
      const deliveryId = String(body.delivery_id ?? "");

      if (!/^[0-9a-f-]{36}$/i.test(deliveryId)) {
        return json({ error: "Invalid delivery." }, 400);
      }

      const { error } = await admin.rpc("admin_retry_delivery", {
        p_delivery_id: deliveryId,
        p_actor: user.id,
      });

      if (error) {
        if (/not found|already queued|out of date/.test(error.message ?? "")) {
          return json({ error: error.message }, 409);
        }
        throw error;
      }

      return json({ success: true });
    }

    const [summary, deliveries, logs] = await Promise.all([
      admin.rpc("admin_store_insights"),
      admin
        .from("deliveries")
        .select(`
          id, channel, status, recipient, attempt_count, last_error,
          next_attempt_at, sent_at, updated_at,
          order:orders(order_reference, product_name_snapshot, customer:customers(email))
        `)
        .order("updated_at", { ascending: false })
        .limit(LIST_LIMIT),
      admin
        .from("order_logs")
        .select(`
          id, action, actor_type, actor_user_id, details, created_at,
          order:orders(order_reference)
        `)
        .order("created_at", { ascending: false })
        .limit(LIST_LIMIT),
    ]);

    const error = summary.error || deliveries.error || logs.error;
    if (error) throw error;

    const actorIds = [
      ...new Set(
        (logs.data ?? []).map((log: any) => log.actor_user_id).filter(Boolean)
      ),
    ] as string[];

    const actors = new Map(
      await Promise.all(
        actorIds.map(async (id): Promise<[string, string | null]> => {
          const { data } = await admin.auth.admin.getUserById(id);
          return [id, data?.user?.email ?? null];
        })
      )
    );

    return json({
      ...summary.data,
      deliveries: deliveries.data,
      logs: (logs.data ?? []).map(({ actor_user_id, ...log }: any) => ({
        ...log,
        actor_email: actors.get(actor_user_id) ?? null,
      })),
    });
  } catch (error) {
    console.error("admin-insights failed:", error);
    return json({ error: "The admin request could not be completed." }, 500);
  }
});
