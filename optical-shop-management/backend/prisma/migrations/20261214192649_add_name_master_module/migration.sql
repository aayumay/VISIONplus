-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "preferred_color" TEXT,
ADD COLUMN     "preferred_frame" TEXT,
ADD COLUMN     "preferred_lens" TEXT;

-- AlterTable
ALTER TABLE "invoice_items" ADD COLUMN     "hsn_sac" TEXT,
ADD COLUMN     "master_item_id" UUID;

-- CreateTable
CREATE TABLE "name_master_items" (
    "id" UUID NOT NULL,
    "item_type" TEXT NOT NULL,
    "company_name" TEXT,
    "name" TEXT NOT NULL,
    "stock_qty" INTEGER,
    "default_color" TEXT,
    "hsn_sac" TEXT,
    "sale_price" DECIMAL(12,2),
    "default_discount" DECIMAL(12,2) DEFAULT 0,
    "tax_rate" DECIMAL(5,2) DEFAULT 0,
    "usage_count" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "name_master_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "color_masters" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "usage_count" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "color_masters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "power_masters" (
    "id" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "numeric_value" DOUBLE PRECISION NOT NULL,
    "power_type" TEXT NOT NULL DEFAULT 'SPH',
    "usage_count" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "power_masters_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "name_master_items_item_type_is_active_idx" ON "name_master_items"("item_type", "is_active");

-- CreateIndex
CREATE INDEX "name_master_items_item_type_company_name_idx" ON "name_master_items"("item_type", "company_name");

-- CreateIndex
CREATE INDEX "name_master_items_name_idx" ON "name_master_items"("name");

-- CreateIndex
CREATE UNIQUE INDEX "color_masters_name_key" ON "color_masters"("name");

-- CreateIndex
CREATE INDEX "color_masters_is_active_idx" ON "color_masters"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "power_masters_label_key" ON "power_masters"("label");

-- CreateIndex
CREATE INDEX "power_masters_is_active_power_type_idx" ON "power_masters"("is_active", "power_type");

-- CreateIndex
CREATE INDEX "power_masters_numeric_value_idx" ON "power_masters"("numeric_value");

-- CreateIndex
CREATE INDEX "invoice_items_master_item_id_idx" ON "invoice_items"("master_item_id");

-- AddForeignKey
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_master_item_id_fkey" FOREIGN KEY ("master_item_id") REFERENCES "name_master_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;
