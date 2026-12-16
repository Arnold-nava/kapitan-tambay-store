# KAPITAN TAMBAY — Initial Database Plan

Planned tables:

## products
- id (uuid, primary key)
- slug (unique)
- name
- version
- description
- price_amount (integer, smallest currency unit)
- currency (e.g. PHP)
- private_file_path
- discord_role_id (nullable)
- is_active
- created_at

## customers
- id (uuid, primary key)
- email
- discord_user_id (nullable, unique)
- discord_username (nullable)
- created_at

## orders
- id (uuid, primary key)
- order_reference (unique, non-guessable)
- customer_id
- product_id
- amount
- currency
- status (`pending_review`, `approved`, `rejected`)
- terms_version
- privacy_version
- accepted_at
- created_at

## payments
- id (uuid, primary key)
- order_id
- method (`gcash`, `maya`, `bank_transfer`)
- transaction_reference (nullable)
- receipt_path
- verification_status
- reviewed_by (nullable)
- reviewed_at (nullable)
- rejection_reason (nullable)

## deliveries
- id (uuid, primary key)
- order_id
- email_status
- email_sent_at (nullable)
- discord_status
- discord_role_assigned_at (nullable)
- discord_dm_sent_at (nullable)
- last_error (nullable)
- updated_at

## order_logs
- id (uuid, primary key)
- order_id
- actor_admin_id
- action
- details (jsonb)
- created_at

Security and RLS policies must be designed before enabling public access. Do not expose private receipt paths, product paths, admin data, or approval operations to anonymous clients.
