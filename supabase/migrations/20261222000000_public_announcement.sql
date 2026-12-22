-- The storefront shows the announcement to every visitor. Only admins can
-- change it, through the existing "Admins can manage site settings" policy.
create policy "Public can read the announcement"
  on public.site_settings
  for select
  to anon, authenticated
  using (key = 'announcement');
