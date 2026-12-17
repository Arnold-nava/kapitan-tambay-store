import { Client, Events, GatewayIntentBits } from "discord.js";

import { sendAlert } from "./alerts.js";
import { buildWelcomeMessage } from "./messages.js";

/** Makes deliveries that were waiting for a server join due immediately. */
export async function releaseWaitingDeliveries(supabase, userId = null) {
  let query = supabase
    .from("deliveries")
    .update({
      next_attempt_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("channel", "discord")
    .eq("status", "pending")
    .like("last_error", "WAITING_FOR_JOIN%");

  if (userId) query = query.eq("recipient", userId);

  const { data, error } = await query.select("id");
  if (error) throw error;

  return data?.length || 0;
}

/**
 * Gives a returning member the roles of every order already delivered to
 * this Discord account, whichever email addresses they were placed with.
 */
export async function restoreMemberRoles({ supabase, discord }, userId) {
  const { data, error } = await supabase
    .from("deliveries")
    .select("orders!inner(status, products!inner(discord_role_id))")
    .eq("channel", "discord")
    .eq("status", "sent")
    .eq("recipient", userId)
    .eq("orders.status", "approved");

  if (error) throw error;

  const roleIds = new Set(
    (data || [])
      .map((delivery) => delivery.orders?.products?.discord_role_id)
      .filter(Boolean)
  );

  if (!roleIds.size) return 0;

  const member = await discord.getMember(userId);
  if (!member) return 0;

  let added = 0;
  for (const roleId of roleIds) {
    if (member.roles.includes(roleId)) continue;
    await discord.addRole(userId, roleId);
    added += 1;
  }

  return added;
}

async function welcome({ config, discord }, userId) {
  const message = buildWelcomeMessage(userId, config.storeUrl);

  if (config.discordWelcomeChannelId) {
    await discord.sendChannelMessage(
      config.discordWelcomeChannelId,
      message,
      userId
    );
    return;
  }

  await discord.sendDM(userId, message);
}

/** Each step runs even when an earlier one fails. */
export async function handleMemberJoin(context, userId) {
  const steps = [
    ["welcome message", () => welcome(context, userId)],
    ["role restore", () => restoreMemberRoles(context, userId)],
    [
      "delivery release",
      async () => {
        const released = await releaseWaitingDeliveries(
          context.supabase,
          userId
        );
        if (released) context.onReleased();
      },
    ],
  ];

  for (const [name, run] of steps) {
    try {
      await run();
    } catch (error) {
      console.error(`Discord ${name} failed for ${userId}:`, error.message);
    }
  }
}

/** Returns an async stop function. Orders still deliver if login fails. */
export function startDiscordBot(context) {
  const { config, supabase, onReleased } = context;

  const client = new Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers],
  });

  client.once(Events.ClientReady, async () => {
    console.log(`Discord bot connected as ${client.user.tag}.`);

    // Catch customers who joined while the bot was offline.
    try {
      if (await releaseWaitingDeliveries(supabase)) onReleased();
    } catch (error) {
      console.error("Could not release waiting deliveries:", error.message);
    }
  });

  client.on(Events.GuildMemberAdd, (member) => {
    if (member.user.bot || member.guild.id !== config.discordGuildId) return;
    void handleMemberJoin(context, member.id);
  });

  client.on(Events.Error, (error) => {
    console.error("Discord gateway error:", error.message);
  });

  client.login(config.discordToken).catch(async (error) => {
    const hint = /disallowed intents/i.test(error.message)
      ? " Enable Server Members Intent in the Discord Developer Portal (Bot page)."
      : "";
    const message =
      `Discord bot could not connect: ${error.message}.${hint} ` +
      "Join detection and welcome messages are off; waiting orders are re-checked every 15 minutes.";

    console.error(message);
    await sendAlert(config.alertWebhookUrl, message);
  });

  return async () => {
    await client.destroy();
  };
}
