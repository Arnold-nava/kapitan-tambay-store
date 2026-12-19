# Deployment and setup

## 1. Deploy the database and functions

Order matters: the functions use the new database functions.

```powershell
supabase db push
```

```powershell
supabase functions deploy submit-order order-status admin-orders admin-insights
```

```powershell
supabase secrets set DISCORD_INVITE_URL=https://discord.gg/YOUR_INVITE
```

### Adding customers to the server

When customers connect Discord, the `discord-join` function adds them to the server. It needs `DISCORD_BOT_TOKEN` and `DISCORD_GUILD_ID` in the Supabase secrets, with the same values as the server environment. From PowerShell in the project folder:

```powershell
npx supabase secrets set --yes ((Select-String '^DISCORD_(BOT_TOKEN|GUILD_ID)=' .env).Line -replace '["'']','')
```

The bot and the Supabase Discord login must use the same Discord application, and the bot needs the **Create Invite** permission.

### Order alerts on Discord

In a private channel, open **Edit Channel > Integrations > Webhooks**, create a webhook and copy its URL. Add it in the Supabase dashboard under **Edge Functions > Secrets** as `DISCORD_ORDER_WEBHOOK_URL`. Treat it like a password: anyone who has it can post in that channel. Then set the admin and store addresses used in the alert:

```powershell
supabase secrets set ADMIN_URL=https://YOUR-ADMIN-SITE STORE_URL=https://YOUR-STORE-SITE
```

### Public sales log on Discord

Each approved payment can post the product, price and time to a channel customers can read. It never includes the buyer or the order reference. Create a webhook in that channel and save its URL in the Supabase secrets as `DISCORD_SALES_WEBHOOK_URL`. Do not reuse the order alert webhook, which belongs in a private channel. Leave it unset to turn the log off.

Then deploy the storefront and admin sites.

## 2. Discord bot

1. In the [Discord Developer Portal](https://discord.com/developers/applications), open the bot and turn on **Server Members Intent** on the Bot page. Without it, the bot cannot see people joining.
2. In the server's role settings, drag the bot's role above every product role.
3. Give the bot **Manage Roles**, plus **View Channel** and **Send Messages** in the welcome channel.
4. Create an invite that never expires and set it as `DISCORD_INVITE_URL` in the server environment and in the Supabase secrets.

Check the setup without sending anything:

```powershell
npm run check --workspace @kapitan-tambay/server
```

## 3. Host the server continuously

The server must stay running: it sends emails and keeps the Discord bot online. Use a host with always-on containers or processes. Serverless hosts such as Vercel, and free plans that sleep, will not work.

- Build from the repository root with `apps/server/Dockerfile`, or run `npm ci` then `npm start --workspace @kapitan-tambay/server`.
- Set the variables listed in `apps/server/.env.example`.
- Run **one** copy. After the hosted one is live, set `DELIVERY_WORKER_ENABLED=false` on your own computer.

## 4. Email and spam

SPF, DKIM and DMARC are DNS records on the domain in your From address. While you send from `@gmail.com`, Google controls that domain and you cannot add records. To control them:

1. Buy a domain.
2. Use it with Google Workspace, or with a sending service such as Resend, Brevo or Amazon SES.
3. Add the SPF and DKIM records the provider gives you.
4. Add a DMARC record at `_dmarc.yourdomain.com`, starting with `v=DMARC1; p=none; rua=mailto:you@yourdomain.com`. Change `p=none` to `p=quarantine` once reports show your mail passing.
5. Update the `SMTP_*` and `EMAIL_FROM` variables. No code change is needed.

## 5. Backups and monitoring

- **Database:** check which automatic backups your Supabase plan includes under Database > Backups. Otherwise run `supabase db dump --linked --data-only -f backup.sql` on a schedule (needs Docker) and keep the file private, since it contains customer emails.
- **Files:** database backups do not include Storage. Keep your own copies of the product ZIP files.
- **Uptime:** point a monitor at `/api/health`. It returns 503 when deliveries have stopped for 5 minutes.
- **Failures:** set `DISCORD_ALERT_WEBHOOK_URL` to get a message when a delivery needs manual review.

## 6. Test before launch

Use your own email and a second Discord account.

| Test | Expected result |
| --- | --- |
| Buy with Discord linked, already in the server | Email, role and one DM arrive |
| Buy with Discord linked, not in the server | Deliveries shows "waiting for join"; role and DM arrive after joining |
| Buy a second product with the same account | Second role is added and the first stays |
| Buy without Discord | Email only |
| Reject a payment with a note | `/order` shows the note and no download |
| Request a new receipt | `/order` accepts a new file and the order can be reviewed again |
| Open an old download link after 7 days | Link fails; `/order` gives a new one |
| Leave and rejoin the Discord server | Roles come back |
