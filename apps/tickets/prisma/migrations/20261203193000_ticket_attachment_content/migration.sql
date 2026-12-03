ALTER TABLE "ticket_attachments" ADD COLUMN "mimeType" VARCHAR(120) NOT NULL DEFAULT 'application/octet-stream';
ALTER TABLE "ticket_attachments" ADD COLUMN "sizeBytes" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "ticket_attachments" ADD COLUMN "content" BYTEA;
