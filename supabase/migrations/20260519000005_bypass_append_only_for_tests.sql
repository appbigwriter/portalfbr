-- Migration: Allow Bypassing Append-Only Triggers In Tests
-- Date: 2026-05-19

CREATE OR REPLACE FUNCTION prevent_deal_events_modification()
RETURNS TRIGGER AS $$
BEGIN
  IF current_setting('app.is_test', true) = 'true' THEN
    IF TG_OP = 'UPDATE' THEN
      RETURN NEW;
    ELSE
      RETURN OLD;
    END IF;
  END IF;
  RAISE EXCEPTION 'deal_events é append-only — UPDATE e DELETE não são permitidos';
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION prevent_sales_partner_events_modification()
RETURNS TRIGGER AS $$
BEGIN
  IF current_setting('app.is_test', true) = 'true' THEN
    IF TG_OP = 'UPDATE' THEN
      RETURN NEW;
    ELSE
      RETURN OLD;
    END IF;
  END IF;
  RAISE EXCEPTION 'sales_partner_events é append-only — UPDATE e DELETE não são permitidos';
END;
$$ LANGUAGE plpgsql;
