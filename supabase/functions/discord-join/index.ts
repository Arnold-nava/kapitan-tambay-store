import { createClient } from "npm:@supabase/supabase-js@2.95.0";
import { getDiscordId } from "../_shared/discord.ts";
import { corsHeaders, json } from "../_shared/http.ts";

/**
 * Adds a customer who just connected Discord to the server. Product roles
 * are not given here: the delivery worker adds them after approval.
 */
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const botToken = Deno.env.get("DISCORD_BOT_TOKEN");
  const guildId = Deno.env.get("DISCORD_GUILD_ID");

  if (!supabaseUrl || !serviceKey || !botToken || !guildId) {
    return json({ error: "Server is not configured." }, 500);
  }

  try {
    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const discordId = await getDiscordId(admin, req);
    if (!discordId) return json({ error: "Connect Discord first." }, 401);

    const body = await req.json().catch(() => null);
    const discordToken = body?.discord_token;

    if (typeof discordToken !== "string" || !discordToken || discordToken.length > 500) {
      return json({ error: "Connect Discord again." }, 400);
    }

    // Discord refuses a token that does not belong to this user.
    const response = await fetch(
      `https://discord.com/api/v10/guilds/${guildId}/members/${discordId}`,
      {
        method: "PUT",
        headers: {
          Authorization: `Bot ${botToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ access_token: discordToken }),
        signal: AbortSignal.timeout(10_000),
      }
    );

    if (!response.ok) {
      const { code } = await response.json().catch(() => ({}));
      console.error(`Discord join returned HTTP ${response.status}, code ${code}.`);
      return json({ error: "Could not add you to the Discord server." }, 502);
    }

    // 201: added. 204: they were already a member.
    return json({ already_member: response.status === 204 });
  } catch (error) {
    console.error("discord-join failed:", (error as Error).name);
    return json({ error: "Could not add you to the Discord server." }, 500);
  }
});
