-- ============================================================================
-- Migración 002: Acceso directo por DNI sin inicio de sesión (flujo ciudadano)
-- Mantiene trazabilidad, consentimiento Ley 29733, cifrado y rate limiting.
-- ============================================================================

ALTER TABLE consents
  ALTER COLUMN requested_by_user_id DROP NOT NULL;

ALTER TABLE consents
  ADD COLUMN IF NOT EXISTS requester_hash TEXT;

UPDATE consents
SET requester_hash = COALESCE(requester_hash, ip_hash)
WHERE requester_hash IS NULL;

ALTER TABLE consents
  ALTER COLUMN requester_hash SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_consents_requester_hash
  ON consents (requester_hash, granted_at DESC);

ALTER TABLE credit_queries
  ALTER COLUMN requested_by_user_id DROP NOT NULL;

ALTER TABLE credit_queries
  ADD COLUMN IF NOT EXISTS requester_hash TEXT;

UPDATE credit_queries
SET requester_hash = COALESCE(requester_hash, 'legacy')
WHERE requester_hash IS NULL;

ALTER TABLE credit_queries
  ALTER COLUMN requester_hash SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_credit_queries_requester_hash
  ON credit_queries (requester_hash, executed_at DESC);

ALTER TABLE audit_logs
  ADD COLUMN IF NOT EXISTS requester_hash TEXT;

CREATE INDEX IF NOT EXISTS idx_audit_logs_requester_hash
  ON audit_logs (requester_hash, created_at DESC);
