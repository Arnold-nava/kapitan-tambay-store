
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import nodemailer from "nodemailer";
import { createClient } from "@supabase/supabase-js";

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));

dotenv.config({
  path: path.resolve(currentDirectory, "../../../../.env"),
});

let failed = false;

function pass(message) {
  console.log(`PASS: ${message}`);
}

function fail(message, error) {
  failed = true;
  console.error(`FAIL: ${message}`);
  if (error) console.error(error.message || error);
}

async function testSupabase() {
  console.log("\n--- SUPABASE ---");

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    fail("Supabase configuration is missing.");
    return;
  }

  try {
    const supabase = createClient(url, key, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    const { data, error } = await supabase
      .from("products")
      .select("id, name, discord_role_id");

    if (error) throw error;

    pass(`Connected to Supabase. Found ${data.length} products.`);

    const { data: buckets, error: bucketError } =
      await supabase.storage.listBuckets();

    if (bucketError) throw bucketError;

    const bucketExists = buckets.some(
      (bucket) => bucket.name === "product-files"
    );

    if (bucketExists) {
      pass("Private product-files bucket exists.");
    } else {
      fail("product-files bucket was not found.");
    }

    return data;
  } catch (error) {
    fail("Supabase connection failed.", error);
    return [];
  }
}

async function testEmail() {
  console.log("\n--- GMAIL SMTP ---");

  const user = process.env.SMTP_USER;
  const password = process.env.SMTP_PASS;

  if (!user || !password) {
    fail("SMTP_USER or SMTP_PASS is missing.");
    return;
  }

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port: Number(process.env.SMTP_PORT || 465),
    secure: process.env.SMTP_SECURE !== "false",
    auth: {
      user,
      pass: password.replace(/\s/g, ""),
    },
  });

  try {
    await transporter.verify();
    pass("Gmail SMTP connection and authentication successful.");
  } catch (error) {
    fail("Gmail SMTP verification failed.", error);
  } finally {
    transporter.close();
  }
}

async function discordRequest(endpoint, token) {
  const response = await fetch(
    `https://discord.com/api/v10${endpoint}`,
    {
      headers: {
        Authorization: `Bot ${token}`,
      },
    }
  );

  if (!response.ok) {
    throw new Error(`Discord API returned HTTP ${response.status}.`);
  }

  return response.json();
}

async function testDiscord(products = []) {
  console.log("\n--- DISCORD ---");

  const token = process.env.DISCORD_BOT_TOKEN;
  const guildId = process.env.DISCORD_GUILD_ID;

  if (!token || !guildId) {
    fail("Discord bot token or server ID is missing.");
    return;
  }

  try {
    const bot = await discordRequest("/users/@me", token);
    pass(`Bot authenticated as ${bot.username}.`);

    const [member, roles] = await Promise.all([
      discordRequest(`/guilds/${guildId}/members/${bot.id}`, token),
      discordRequest(`/guilds/${guildId}/roles`, token),
    ]);

    pass("Bot is a member of your Discord server.");

    const botRoleIds = new Set(member.roles);
    const botRoles = roles.filter((role) => botRoleIds.has(role.id));

    const botTopPosition = Math.max(
      0,
      ...botRoles.map((role) => role.position)
    );

    const permissions = roles
      .filter((role) => botRoleIds.has(role.id) || role.id === guildId)
      .reduce(
        (combined, role) => combined | BigInt(role.permissions),
        0n
      );

    const manageRoles = 1n << 28n;
    const administrator = 1n << 3n;

    if (
      (permissions & manageRoles) !== 0n ||
      (permissions & administrator) !== 0n
    ) {
      pass("Bot has Manage Roles permission.");
    } else {
      fail("Bot does not have Manage Roles permission.");
    }

    for (const product of products) {
      if (!product.discord_role_id) continue;

      const targetRole = roles.find(
        (role) => role.id === product.discord_role_id
      );

      if (!targetRole) {
        fail(`Discord role missing for product: ${product.name}`);
      } else if (targetRole.position >= botTopPosition) {
        fail(`Move the bot role above the product role: ${product.name}`);
      } else {
        pass(`Bot can manage the role for: ${product.name}`);
      }
    }
  } catch (error) {
    fail("Discord connection or permission check failed.", error);
  }
}

async function main() {
  console.log("KAPITAN TAMBAY DELIVERY CONNECTION TEST");
  console.log("No emails or Discord roles will be changed.");

  const products = await testSupabase();

  await testEmail();
  await testDiscord(products);

  console.log("\n--- RESULT ---");

  if (failed) {
    console.log("Some checks failed. Keep delivery disabled.");
    process.exitCode = 1;
  } else {
    console.log("All connection checks passed.");
  }
}

main().catch((error) => {
  fail("Unexpected test error.", error);
  process.exitCode = 1;
});
