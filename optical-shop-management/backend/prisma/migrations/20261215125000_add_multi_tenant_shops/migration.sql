CREATE TABLE "shops" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "next_customer_seq" INTEGER NOT NULL DEFAULT 1,
    "next_rx_seq" INTEGER NOT NULL DEFAULT 1,
    "next_invoice_seq" INTEGER NOT NULL DEFAULT 1,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shops_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "users" ADD COLUMN "shop_id" UUID;

ALTER TABLE "shop_settings" ADD COLUMN "shop_id" UUID;

ALTER TABLE "customers" ADD COLUMN "shop_id" UUID;

ALTER TABLE "prescriptions" ADD COLUMN "shop_id" UUID;

ALTER TABLE "customer_notes" ADD COLUMN "shop_id" UUID;

ALTER TABLE "customer_visits" ADD COLUMN "shop_id" UUID;

ALTER TABLE "attachments" ADD COLUMN "shop_id" UUID;

ALTER TABLE "audit_logs" ADD COLUMN "shop_id" UUID;

ALTER TABLE "invoices" ADD COLUMN "shop_id" UUID;

ALTER TABLE "payments" ADD COLUMN "shop_id" UUID;

ALTER TABLE "name_master_items" ADD COLUMN "shop_id" UUID;

ALTER TABLE "color_masters" ADD COLUMN "shop_id" UUID;

ALTER TABLE "power_masters" ADD COLUMN "shop_id" UUID;

INSERT INTO "shops" (
    "id",
    "name",
    "next_customer_seq",
    "next_rx_seq",
    "next_invoice_seq",
    "is_active",
    "created_at",
    "updated_at"
)
SELECT
    gen_random_uuid(),
    COALESCE(
        (
            SELECT NULLIF(TRIM("shop_name"), '')
            FROM "shop_settings"
            ORDER BY "created_at" ASC
            LIMIT 1
        ),
        'Vision + Optician'
    ),
    COALESCE(
        (
            SELECT MAX((substring("customer_code" from '([0-9]{1,9})$'))::int)
            FROM "customers"
            WHERE "customer_code" ~ '-[0-9]{1,9}$'
        ),
        0
    ) + 1,
    COALESCE(
        (
            SELECT MAX((substring("prescription_code" from '([0-9]{1,9})$'))::int)
            FROM "prescriptions"
            WHERE "prescription_code" ~ '-[0-9]{1,9}$'
        ),
        0
    ) + 1,
    COALESCE(
        (
            SELECT MAX((substring("invoice_number" from '([0-9]{1,9})$'))::int)
            FROM "invoices"
            WHERE "invoice_number" ~ '-[0-9]{1,9}$'
        ),
        0
    ) + 1,
    true,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
WHERE EXISTS (SELECT 1 FROM "shop_settings")
   OR EXISTS (SELECT 1 FROM "users")
   OR EXISTS (SELECT 1 FROM "customers")
   OR EXISTS (SELECT 1 FROM "prescriptions")
   OR EXISTS (SELECT 1 FROM "customer_notes")
   OR EXISTS (SELECT 1 FROM "customer_visits")
   OR EXISTS (SELECT 1 FROM "attachments")
   OR EXISTS (SELECT 1 FROM "audit_logs")
   OR EXISTS (SELECT 1 FROM "invoices")
   OR EXISTS (SELECT 1 FROM "payments")
   OR EXISTS (SELECT 1 FROM "name_master_items")
   OR EXISTS (SELECT 1 FROM "color_masters")
   OR EXISTS (SELECT 1 FROM "power_masters");

UPDATE "users"
SET "shop_id" = (SELECT "id" FROM "shops" ORDER BY "created_at" ASC LIMIT 1)
WHERE "shop_id" IS NULL;

UPDATE "shop_settings"
SET "shop_id" = (SELECT "id" FROM "shops" ORDER BY "created_at" ASC LIMIT 1)
WHERE "shop_id" IS NULL;

UPDATE "customers"
SET "shop_id" = (SELECT "id" FROM "shops" ORDER BY "created_at" ASC LIMIT 1)
WHERE "shop_id" IS NULL;

UPDATE "prescriptions"
SET "shop_id" = (SELECT "id" FROM "shops" ORDER BY "created_at" ASC LIMIT 1)
WHERE "shop_id" IS NULL;

UPDATE "customer_notes"
SET "shop_id" = (SELECT "id" FROM "shops" ORDER BY "created_at" ASC LIMIT 1)
WHERE "shop_id" IS NULL;

UPDATE "customer_visits"
SET "shop_id" = (SELECT "id" FROM "shops" ORDER BY "created_at" ASC LIMIT 1)
WHERE "shop_id" IS NULL;

UPDATE "attachments"
SET "shop_id" = (SELECT "id" FROM "shops" ORDER BY "created_at" ASC LIMIT 1)
WHERE "shop_id" IS NULL;

UPDATE "audit_logs"
SET "shop_id" = (SELECT "id" FROM "shops" ORDER BY "created_at" ASC LIMIT 1)
WHERE "shop_id" IS NULL;

UPDATE "invoices"
SET "shop_id" = (SELECT "id" FROM "shops" ORDER BY "created_at" ASC LIMIT 1)
WHERE "shop_id" IS NULL;

UPDATE "payments"
SET "shop_id" = (SELECT "id" FROM "shops" ORDER BY "created_at" ASC LIMIT 1)
WHERE "shop_id" IS NULL;

UPDATE "name_master_items"
SET "shop_id" = (SELECT "id" FROM "shops" ORDER BY "created_at" ASC LIMIT 1)
WHERE "shop_id" IS NULL;

UPDATE "color_masters"
SET "shop_id" = (SELECT "id" FROM "shops" ORDER BY "created_at" ASC LIMIT 1)
WHERE "shop_id" IS NULL;

UPDATE "power_masters"
SET "shop_id" = (SELECT "id" FROM "shops" ORDER BY "created_at" ASC LIMIT 1)
WHERE "shop_id" IS NULL;

ALTER TABLE "users" ALTER COLUMN "shop_id" SET NOT NULL;

ALTER TABLE "shop_settings" ALTER COLUMN "shop_id" SET NOT NULL;

ALTER TABLE "customers" ALTER COLUMN "shop_id" SET NOT NULL;

ALTER TABLE "prescriptions" ALTER COLUMN "shop_id" SET NOT NULL;

ALTER TABLE "customer_notes" ALTER COLUMN "shop_id" SET NOT NULL;

ALTER TABLE "customer_visits" ALTER COLUMN "shop_id" SET NOT NULL;

ALTER TABLE "attachments" ALTER COLUMN "shop_id" SET NOT NULL;

ALTER TABLE "audit_logs" ALTER COLUMN "shop_id" SET NOT NULL;

ALTER TABLE "invoices" ALTER COLUMN "shop_id" SET NOT NULL;

ALTER TABLE "payments" ALTER COLUMN "shop_id" SET NOT NULL;

ALTER TABLE "name_master_items" ALTER COLUMN "shop_id" SET NOT NULL;

ALTER TABLE "color_masters" ALTER COLUMN "shop_id" SET NOT NULL;

ALTER TABLE "power_masters" ALTER COLUMN "shop_id" SET NOT NULL;

DROP INDEX IF EXISTS "users_username_key";

DROP INDEX IF EXISTS "customers_customer_code_key";

DROP INDEX IF EXISTS "customers_normalized_phone_idx";

DROP INDEX IF EXISTS "customers_archived_at_idx";

DROP INDEX IF EXISTS "prescriptions_prescription_code_key";

DROP INDEX IF EXISTS "prescriptions_next_review_date_idx";

DROP INDEX IF EXISTS "invoices_invoice_number_key";

DROP INDEX IF EXISTS "invoices_status_idx";

DROP INDEX IF EXISTS "name_master_items_item_type_is_active_idx";

DROP INDEX IF EXISTS "name_master_items_item_type_company_name_idx";

DROP INDEX IF EXISTS "color_masters_name_key";

DROP INDEX IF EXISTS "color_masters_is_active_idx";

DROP INDEX IF EXISTS "power_masters_label_key";

DROP INDEX IF EXISTS "power_masters_is_active_power_type_idx";

DROP INDEX IF EXISTS "power_masters_numeric_value_idx";

CREATE INDEX "users_shop_id_idx" ON "users"("shop_id");

CREATE UNIQUE INDEX "users_shop_id_username_key" ON "users"("shop_id", "username");

CREATE UNIQUE INDEX "shop_settings_shop_id_key" ON "shop_settings"("shop_id");

CREATE INDEX "customers_shop_id_idx" ON "customers"("shop_id");

CREATE INDEX "customers_shop_id_normalized_phone_idx" ON "customers"("shop_id", "normalized_phone");

CREATE INDEX "customers_shop_id_archived_at_idx" ON "customers"("shop_id", "archived_at");

CREATE UNIQUE INDEX "customers_shop_id_customer_code_key" ON "customers"("shop_id", "customer_code");

CREATE INDEX "prescriptions_shop_id_idx" ON "prescriptions"("shop_id");

CREATE INDEX "prescriptions_shop_id_next_review_date_idx" ON "prescriptions"("shop_id", "next_review_date");

CREATE UNIQUE INDEX "prescriptions_shop_id_prescription_code_key" ON "prescriptions"("shop_id", "prescription_code");

CREATE INDEX "customer_notes_shop_id_idx" ON "customer_notes"("shop_id");

CREATE INDEX "customer_visits_shop_id_idx" ON "customer_visits"("shop_id");

CREATE INDEX "attachments_shop_id_idx" ON "attachments"("shop_id");

CREATE INDEX "audit_logs_shop_id_idx" ON "audit_logs"("shop_id");

CREATE INDEX "invoices_shop_id_idx" ON "invoices"("shop_id");

CREATE INDEX "invoices_shop_id_status_idx" ON "invoices"("shop_id", "status");

CREATE UNIQUE INDEX "invoices_shop_id_invoice_number_key" ON "invoices"("shop_id", "invoice_number");

CREATE INDEX "payments_shop_id_idx" ON "payments"("shop_id");

CREATE INDEX "name_master_items_shop_id_idx" ON "name_master_items"("shop_id");

CREATE INDEX "name_master_items_shop_id_item_type_is_active_idx" ON "name_master_items"("shop_id", "item_type", "is_active");

CREATE INDEX "name_master_items_shop_id_item_type_company_name_idx" ON "name_master_items"("shop_id", "item_type", "company_name");

CREATE INDEX "color_masters_shop_id_is_active_idx" ON "color_masters"("shop_id", "is_active");

CREATE UNIQUE INDEX "color_masters_shop_id_name_key" ON "color_masters"("shop_id", "name");

CREATE INDEX "power_masters_shop_id_is_active_power_type_idx" ON "power_masters"("shop_id", "is_active", "power_type");

CREATE INDEX "power_masters_shop_id_numeric_value_idx" ON "power_masters"("shop_id", "numeric_value");

CREATE UNIQUE INDEX "power_masters_shop_id_label_key" ON "power_masters"("shop_id", "label");

ALTER TABLE "users" ADD CONSTRAINT "users_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "shop_settings" ADD CONSTRAINT "shop_settings_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "customers" ADD CONSTRAINT "customers_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "customer_notes" ADD CONSTRAINT "customer_notes_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "customer_visits" ADD CONSTRAINT "customer_visits_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "attachments" ADD CONSTRAINT "attachments_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "invoices" ADD CONSTRAINT "invoices_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "payments" ADD CONSTRAINT "payments_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "name_master_items" ADD CONSTRAINT "name_master_items_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "color_masters" ADD CONSTRAINT "color_masters_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "power_masters" ADD CONSTRAINT "power_masters_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
