ALTER TABLE "shop_settings" ALTER COLUMN "state" SET DEFAULT 'Bihar';

ALTER TABLE "shop_settings" ADD COLUMN "terms" TEXT DEFAULT '( Any Branded Glasses once ordered not cancel after 1 hour )';

ALTER TABLE "shop_settings" ADD COLUMN "invoice_prefix" TEXT NOT NULL DEFAULT 'SALE';

ALTER TABLE "invoices" ADD COLUMN "delivery_date" DATE;

ALTER TABLE "invoices" ADD COLUMN "remark" TEXT;

UPDATE "invoices"
SET
  "delivery_date" = COALESCE("delivery_date", "due_date"),
  "remark" = COALESCE("remark", "notes")
WHERE "due_date" IS NOT NULL OR "notes" IS NOT NULL;
