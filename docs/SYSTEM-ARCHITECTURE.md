# KAPITAN TAMBAY — System Architecture

## Applications
- `apps/storefront`: public Vite website and private admin UI (admin routes will be added later).
- `apps/server`: Express API and server-side integrations.
- `supabase`: database migrations and seed data.
- `docs`: project and technical documentation.

## Services
- Supabase PostgreSQL: products, customers, orders, payments, delivery records, audit logs.
- Supabase Storage: private payment receipts and private ZIP product files.
- Resend: transactional email and secure download delivery.
- Discord.js: optional Discord role assignment and direct messages.

## Trust boundaries
- Browser code must never contain service-role keys, Discord bot tokens, or email provider secrets.
- Receipt and product buckets must be private.
- Admin actions must be authenticated and authorized server-side.
- Customers must only be able to submit an order and receipt through narrowly scoped endpoints.
- Payment approval must never be controlled by a customer-facing request.
- Download links should be short-lived signed URLs.
- Fulfillment should be idempotent and independently retryable for email and Discord.

## Order lifecycle
`pending_review -> approved | rejected`

## Delivery lifecycle
Track email and Discord independently. An approved payment remains approved even if one delivery channel fails.
