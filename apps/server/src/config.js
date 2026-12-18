import process from "node:process";

function httpsUrl(name, allowedHosts = null) {
  const value = process.env[name]?.trim();
  if (!value) return null;

  try {
    const url = new URL(value);
    const local = url.hostname === "localhost";

    if (url.protocol !== "https:" && !local) throw new Error("must use https");
    if (allowedHosts && !allowedHosts.includes(url.hostname)) {
      throw new Error(`host must be ${allowedHosts.join(" or ")}`);
    }

    return url.href.replace(/\/$/, "");
  } catch (error) {
    console.error(`Ignoring ${name}: ${error.message}`);
    return null;
  }
}

/** Read after dotenv has loaded (see server.js). */
export function getConfig() {
  return {
    supabaseUrl: process.env.SUPABASE_URL,
    serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
    smtpHost: process.env.SMTP_HOST || "smtp.gmail.com",
    smtpPort: Number(process.env.SMTP_PORT || 465),
    smtpSecure: process.env.SMTP_SECURE !== "false",
    smtpUser: process.env.SMTP_USER,
    smtpPass: process.env.SMTP_PASS?.replace(/\s/g, ""),
    emailFrom: process.env.EMAIL_FROM || process.env.SMTP_USER,
    emailReplyTo: process.env.EMAIL_REPLY_TO || undefined,
    storeUrl: httpsUrl("STORE_URL"),
    discordToken: process.env.DISCORD_BOT_TOKEN,
    discordGuildId: process.env.DISCORD_GUILD_ID,
    discordInviteUrl: httpsUrl("DISCORD_INVITE_URL", [
      "discord.gg",
      "discord.com",
    ]),
    discordWelcomeChannelId: process.env.DISCORD_WELCOME_CHANNEL_ID || null,
    // Falls back to the sales channel. Delivery alerts carry no customer details.
    alertWebhookUrl:
      httpsUrl("DISCORD_ALERT_WEBHOOK_URL", ["discord.com", "discordapp.com"]) ||
      httpsUrl("DISCORD_ORDER_WEBHOOK_URL", ["discord.com", "discordapp.com"]),
    adminUrl: httpsUrl("ADMIN_URL"),
  };
}
