CREATE TYPE "InvoiceStatus" AS ENUM ('NONE', 'PENDING', 'ISSUED', 'FAILED');

ALTER TABLE "student_payments"
  ADD COLUMN "purchaseNumber" VARCHAR(12),
  ADD COLUMN "buyerDocument" VARCHAR(15) NOT NULL DEFAULT '',
  ADD COLUMN "buyerEmail" VARCHAR(160) NOT NULL DEFAULT '',
  ADD COLUMN "buyerAddress" VARCHAR(240) NOT NULL DEFAULT '',
  ADD COLUMN "invoiceStatus" "InvoiceStatus" NOT NULL DEFAULT 'NONE',
  ADD COLUMN "invoiceSeries" VARCHAR(4),
  ADD COLUMN "invoiceNumber" INTEGER,
  ADD COLUMN "invoicePdfUrl" VARCHAR(500),
  ADD COLUMN "invoiceExternalId" VARCHAR(80),
  ADD COLUMN "invoiceError" VARCHAR(160),
  ADD COLUMN "confirmedAt" TIMESTAMP(3),
  ADD COLUMN "enrollmentNotifiedAt" TIMESTAMP(3);

WITH numbered AS (
  SELECT "id", row_number() OVER (ORDER BY "createdAt", "id") AS n
  FROM "student_payments"
)
UPDATE "student_payments" AS payment
SET "purchaseNumber" = lpad(numbered.n::text, 6, '0')
FROM numbered
WHERE payment."id" = numbered."id";

ALTER TABLE "student_payments" ALTER COLUMN "purchaseNumber" SET NOT NULL;
CREATE UNIQUE INDEX "student_payments_purchaseNumber_key" ON "student_payments"("purchaseNumber");

CREATE TABLE "purchase_counters" (
  "id" VARCHAR(32) NOT NULL,
  "value" INTEGER NOT NULL,
  CONSTRAINT "purchase_counters_pkey" PRIMARY KEY ("id")
);

INSERT INTO "purchase_counters" ("id", "value")
SELECT 'purchase', COALESCE(MAX("purchaseNumber"::integer), 0) FROM "student_payments";

CREATE TABLE "invoice_counters" (
  "series" VARCHAR(4) NOT NULL,
  "value" INTEGER NOT NULL,
  CONSTRAINT "invoice_counters_pkey" PRIMARY KEY ("series")
);
