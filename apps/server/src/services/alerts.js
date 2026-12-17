/** Posts operational problems to a private Discord channel. Never throws. */
export async function sendAlert(webhookUrl, message) {
  if (!webhookUrl) return;

  try {
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        content: `⚠️ ${message}`.slice(0, 1900),
        allowed_mentions: { parse: [] },
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      console.error(`Alert webhook returned HTTP ${response.status}.`);
    }
  } catch (error) {
    console.error("Alert webhook failed:", error.message);
  }
}
