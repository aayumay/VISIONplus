-- Add near_pd column to prescriptions
ALTER TABLE "prescriptions" ADD COLUMN "near_pd" DECIMAL(4,1);
