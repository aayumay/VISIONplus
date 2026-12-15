-- AlterTable
ALTER TABLE "invoice_items" ADD COLUMN     "discount_amount" DECIMAL(12,2) NOT NULL DEFAULT 0;
