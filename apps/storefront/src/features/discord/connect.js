import { toast } from "../../toast.js";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
const CONNECTING = "kt-discord-connecting";

/** Opens Discord's approval page. guilds.join lets the bot add the customer. */
export function connectDiscord(supabase, redirectTo) {
  sessionStorage.setItem(CONNECTING, "1");

  return supabase.auth.signInWithOAuth({
    provider: "discord",
    options: { redirectTo, scopes: "identify guilds.join" },
  });
}

/** Adds the customer to the server once, right after they connect. */
export async function joinServerAfterConnect(session) {
  // Only straight after connecting, so people who leave are not added back.
  if (!session?.provider_token || !sessionStorage.getItem(CONNECTING)) return;
  sessionStorage.removeItem(CONNECTING);

  try {
    const response = await fetch(`${SUPABASE_URL}/functions/v1/discord-join`, {
      method: "POST",
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${session.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ discord_token: session.provider_token }),
    });

    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const { already_member: alreadyMember } = await response.json();
    toast(
      alreadyMember
        ? "Discord connected."
        : "Discord connected. You were added to our server.",
      "success"
    );
  } catch (error) {
    console.error("Could not join the Discord server:", error);
    toast("Discord connected, but we could not add you to our server. Please join with the invite link.");
  }
}
