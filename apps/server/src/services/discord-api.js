const API_BASE = "https://discord.com/api/v10";

const UNKNOWN_MEMBER = 10007;
const UNKNOWN_USER = 10013;
const CANNOT_MESSAGE_USER = 50007;
const NO_MUTUAL_GUILDS = 50278;

export class DiscordApiError extends Error {
  constructor(status, code, body) {
    super(`Discord API error ${status}: ${String(body).slice(0, 500)}`);
    this.status = status;
    this.code = code;
  }
}

/** Minimal Discord REST client. The gateway connection lives in discord-bot.js. */
export function createDiscordApi({ token, guildId, fetchImpl = fetch }) {
  async function request(method, path, body, headers = {}) {
    const response = await fetchImpl(`${API_BASE}${path}`, {
      method,
      headers: {
        Authorization: `Bot ${token}`,
        "Content-Type": "application/json",
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });

    const text = await response.text();
    let data = null;

    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      // Proxies in front of Discord can return HTML errors.
    }

    if (!response.ok) {
      throw new DiscordApiError(response.status, data?.code, text);
    }

    return data;
  }

  return {
    /** Returns the guild member, or null when they have not joined the server. */
    async getMember(userId) {
      try {
        return await request("GET", `/guilds/${guildId}/members/${userId}`);
      } catch (error) {
        if ([UNKNOWN_MEMBER, UNKNOWN_USER].includes(error.code)) return null;
        throw error;
      }
    },

    async getChannels() {
      return request("GET", `/guilds/${guildId}/channels`);
    },

    async addRole(userId, roleId) {
      await request(
        "PUT",
        `/guilds/${guildId}/members/${userId}/roles/${roleId}`,
        undefined,
        { "X-Audit-Log-Reason": "Approved Kapitan Tambay Store order" }
      );
    },

    async sendChannelMessage(channelId, message, allowedUserId) {
      return request("POST", `/channels/${channelId}/messages`, {
        ...message,
        allowed_mentions: {
          parse: [],
          users: allowedUserId ? [allowedUserId] : [],
        },
      });
    },

    /**
     * Sends a DM. Returns { sent: false } when the user blocks DMs.
     * Throws with `uncertain = true` when the message may have been accepted.
     */
    async sendDM(userId, message) {
      try {
        const channel = await request("POST", "/users/@me/channels", {
          recipient_id: userId,
        });

        try {
          const sent = await request(
            "POST",
            `/channels/${channel.id}/messages`,
            { ...message, allowed_mentions: { parse: [] } }
          );

          return { sent: true, messageId: sent.id };
        } catch (error) {
          const rejected =
            error instanceof DiscordApiError && error.status < 500;

          if (!rejected) error.uncertain = true;
          throw error;
        }
      } catch (error) {
        if ([CANNOT_MESSAGE_USER, NO_MUTUAL_GUILDS].includes(error.code)) {
          return { sent: false };
        }

        throw error;
      }
    },
  };
}
