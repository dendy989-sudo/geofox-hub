-- Dedicated inbox for public service inquiries. This uses the existing Hub
-- ticket schema, staff authorization, and durable public-ticket rate limits.
insert into public.hub_apps (slug, name, color, website, integration)
values ('geofox-services', 'Geofox Services', '#7964d0', 'https://www.geofoxapps.com', 'generic')
on conflict (slug) do nothing;
