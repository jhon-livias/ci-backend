-- El segundo factor deja de ser obligatorio. Quien ya lo activó lo conserva.
UPDATE "users"
SET "totpRequired" = false,
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "totpRequired" = true
  AND "totpEnabled" = false;
