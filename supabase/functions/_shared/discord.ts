/** The signed-in customer's verified Discord ID, or null. */
export async function getDiscordId(admin: any, req: Request): Promise<string | null> {
  const token = req.headers.get("Authorization")?.replace(/^Bearer /, "");
  if (!token) return null;

  const { data, error } = await admin.auth.getUser(token);
  if (error || !data?.user) return null;

  // Only identity_data is verified. Users can edit their own user_metadata.
  const identity = data.user.identities?.find(
    (item: any) => item.provider === "discord"
  )?.identity_data;

  return String(identity?.provider_id || identity?.sub || "") || null;
}
