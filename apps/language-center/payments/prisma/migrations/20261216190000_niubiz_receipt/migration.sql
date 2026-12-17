ALTER TABLE "student_payments"
  ADD COLUMN "gatewayResult" VARCHAR(16) NOT NULL DEFAULT '',
  ADD COLUMN "gatewayCard" VARCHAR(64) NOT NULL DEFAULT '',
  ADD COLUMN "gatewayCurrency" VARCHAR(3) NOT NULL DEFAULT '',
  ADD COLUMN "gatewayTransactionAt" VARCHAR(32) NOT NULL DEFAULT '',
  ADD COLUMN "gatewayDeclineReason" VARCHAR(160) NOT NULL DEFAULT '';
