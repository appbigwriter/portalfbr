ALTER TABLE deals
DROP CONSTRAINT IF EXISTS deals_source_check;

ALTER TABLE deals
ADD CONSTRAINT deals_source_check
CHECK (source IN ('fbr_leads', 'fbr_mkt', 'manual'));
