-- Server-side event rows carry the rendered site version, validated, from the
-- Worker's own SHIPSITE_EVENT_VERSION; absent or invalid, the column is empty.
ALTER TABLE payment_events_analytics ADD COLUMN site_version_id TEXT;
