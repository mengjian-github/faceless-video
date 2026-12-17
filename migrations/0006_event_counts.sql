ALTER TABLE shipsite_events ADD COLUMN sid TEXT;
ALTER TABLE shipsite_events ADD COLUMN occurred_at TEXT;
UPDATE shipsite_events SET occurred_at = created_at WHERE occurred_at IS NULL;
CREATE INDEX idx_events_occurred_at ON shipsite_events(occurred_at);
