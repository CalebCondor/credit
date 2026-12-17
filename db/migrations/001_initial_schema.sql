-- ============================================================================
-- Migración 001: Esquema inicial del Sistema de Historial Crediticio – Perú
-- Cumplimiento: Ley N.° 29733 (LPDP), Ley N.° 27489 (CEPIR), Res. SBS 11356-2008
-- Motor: PostgreSQL (consultas SQL directas sin ORM)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Control de migraciones
CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Usuarios de la plataforma (RBAC)
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'USER' CHECK (role IN ('USER', 'ANALYST', 'ADMIN')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users (email);

-- 3. Sesiones seguras en servidor (cookies HttpOnly solo portan token opaco)
CREATE TABLE IF NOT EXISTS sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  ip_hash TEXT,
  user_agent TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions (token_hash);
CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions (user_id);

-- 4. Titulares consultados (DNI cifrado con AES-256-GCM + índice HMAC-SHA256)
CREATE TABLE IF NOT EXISTS credit_subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dni_hmac TEXT NOT NULL UNIQUE,
  dni_encrypted TEXT NOT NULL,
  dni_last4 CHAR(4) NOT NULL,
  full_name_encrypted TEXT,
  sbs_code_encrypted TEXT,
  identity_verified_source TEXT,
  identity_verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_credit_subjects_dni_hmac ON credit_subjects (dni_hmac);

-- 5. Consentimientos expresos del titular (Ley N.° 29733)
CREATE TABLE IF NOT EXISTS consents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id UUID NOT NULL REFERENCES credit_subjects(id) ON DELETE CASCADE,
  requested_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  holder_full_name_encrypted TEXT NOT NULL,
  purpose TEXT NOT NULL,
  scope TEXT[] NOT NULL,
  consent_version TEXT NOT NULL,
  legal_text_hash TEXT NOT NULL,
  accepted_terms BOOLEAN NOT NULL DEFAULT TRUE CHECK (accepted_terms = TRUE),
  ip_hash TEXT NOT NULL,
  user_agent TEXT NOT NULL,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  revocation_reason TEXT
);

CREATE INDEX IF NOT EXISTS idx_consents_subject_active
  ON consents (subject_id, expires_at)
  WHERE revoked_at IS NULL;

-- 6. Registro de consultas crediticias ejecutadas
CREATE TABLE IF NOT EXISTS credit_queries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id UUID NOT NULL REFERENCES credit_subjects(id) ON DELETE CASCADE,
  consent_id UUID NOT NULL REFERENCES consents(id) ON DELETE RESTRICT,
  requested_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  report_period CHAR(7) NOT NULL, -- Formato YYYY-MM
  query_mode TEXT NOT NULL CHECK (query_mode IN ('LIVE_ADAPTERS', 'TITULAR_INGESTION', 'HYBRID')),
  status TEXT NOT NULL CHECK (
    status IN ('COMPLETED', 'PARTIAL', 'NO_CONFIGURED_PROVIDERS', 'FAILED')
  ),
  providers_requested TEXT[] NOT NULL,
  providers_succeeded TEXT[] NOT NULL DEFAULT '{}',
  providers_unconfigured TEXT[] NOT NULL DEFAULT '{}',
  providers_failed TEXT[] NOT NULL DEFAULT '{}',
  summary_message TEXT,
  executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_credit_queries_subject_executed
  ON credit_queries (subject_id, executed_at DESC);
CREATE INDEX IF NOT EXISTS idx_credit_queries_user_executed
  ON credit_queries (requested_by_user_id, executed_at DESC);

-- 7. Snapshots individuales por fuente (trazabilidad e integridad)
CREATE TABLE IF NOT EXISTS provider_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  query_id UUID NOT NULL REFERENCES credit_queries(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES credit_subjects(id) ON DELETE CASCADE,
  provider_code TEXT NOT NULL,
  provider_name TEXT NOT NULL,
  data_origin TEXT NOT NULL CHECK (data_origin IN ('OFFICIAL', 'PRIVATE', 'HISTORICAL')),
  status TEXT NOT NULL CHECK (
    status IN ('SUCCESS', 'NOT_CONFIGURED', 'ERROR', 'NO_DATA', 'UNAUTHORIZED')
  ),
  provider_scale_label TEXT,
  provider_score_raw TEXT,
  provider_rating_raw TEXT,
  report_period CHAR(7) NOT NULL,
  source_updated_at TIMESTAMPTZ,
  raw_payload_encrypted TEXT,
  error_message TEXT,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_provider_snapshots_query
  ON provider_snapshots (query_id);
CREATE INDEX IF NOT EXISTS idx_provider_snapshots_subject_period
  ON provider_snapshots (subject_id, report_period DESC);

-- 8. Informe crediticio consolidado (salida del Motor de Consolidación)
CREATE TABLE IF NOT EXISTS consolidated_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  query_id UUID NOT NULL UNIQUE REFERENCES credit_queries(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES credit_subjects(id) ON DELETE CASCADE,
  report_period CHAR(7) NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'PEN',
  total_debt NUMERIC(14, 2) NOT NULL DEFAULT 0,
  overdue_debt NUMERIC(14, 2) NOT NULL DEFAULT 0,
  refinanced_debt NUMERIC(14, 2) NOT NULL DEFAULT 0,
  available_credit_lines NUMERIC(14, 2) NOT NULL DEFAULT 0,
  entities_count INTEGER NOT NULL DEFAULT 0,
  active_credits_count INTEGER NOT NULL DEFAULT 0,
  closed_credits_count INTEGER NOT NULL DEFAULT 0,
  max_days_overdue INTEGER NOT NULL DEFAULT 0,
  worst_sbs_classification TEXT NOT NULL CHECK (
    worst_sbs_classification IN ('NORMAL', 'CPP', 'DEFICIENTE', 'DUDOSO', 'PERDIDA', 'SIN_CALIFICACION')
  ),
  health_score INTEGER NOT NULL CHECK (health_score BETWEEN 0 AND 100),
  health_band TEXT NOT NULL CHECK (
    health_band IN ('EXCELENTE', 'BUENA', 'MODERADA', 'RIESGO_ALTO', 'CRITICA', 'SIN_DATOS')
  ),
  deduplicated_count INTEGER NOT NULL DEFAULT 0,
  discrepancies_count INTEGER NOT NULL DEFAULT 0,
  last_source_update TIMESTAMPTZ,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_consolidated_reports_subject_period
  ON consolidated_reports (subject_id, report_period DESC, generated_at DESC);

-- 9. Obligaciones consolidadas (deduplicadas con procedencia explícita)
CREATE TABLE IF NOT EXISTS credit_obligations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id UUID NOT NULL REFERENCES consolidated_reports(id) ON DELETE CASCADE,
  dedup_key TEXT NOT NULL,
  entity_canonical_code TEXT NOT NULL,
  entity_name TEXT NOT NULL,
  credit_type TEXT NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'PEN',
  original_amount NUMERIC(14, 2),
  current_balance NUMERIC(14, 2) NOT NULL DEFAULT 0,
  overdue_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  monthly_installment NUMERIC(14, 2),
  status TEXT NOT NULL CHECK (
    status IN ('VIGENTE', 'VENCIDO', 'REFINANCIADO', 'JUDICIAL', 'CASTIGADO', 'CANCELADO')
  ),
  contracted_at DATE,
  due_at DATE,
  days_overdue INTEGER NOT NULL DEFAULT 0,
  sbs_classification TEXT NOT NULL CHECK (
    sbs_classification IN ('NORMAL', 'CPP', 'DEFICIENTE', 'DUDOSO', 'PERDIDA', 'SIN_CALIFICACION')
  ),
  provider_rating_raw TEXT,
  provider_scale_raw TEXT,
  primary_provider_code TEXT NOT NULL,
  contributing_providers TEXT[] NOT NULL,
  data_origin TEXT NOT NULL CHECK (data_origin IN ('OFFICIAL', 'PRIVATE', 'HISTORICAL')),
  source_updated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_credit_obligations_report
  ON credit_obligations (report_id);

-- 10. Historial mensual de pagos por obligación
CREATE TABLE IF NOT EXISTS obligation_payment_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  obligation_id UUID NOT NULL REFERENCES credit_obligations(id) ON DELETE CASCADE,
  period CHAR(7) NOT NULL, -- YYYY-MM
  sbs_classification TEXT NOT NULL CHECK (
    sbs_classification IN ('NORMAL', 'CPP', 'DEFICIENTE', 'DUDOSO', 'PERDIDA', 'SIN_CALIFICACION')
  ),
  days_overdue INTEGER NOT NULL DEFAULT 0,
  balance NUMERIC(14, 2) NOT NULL DEFAULT 0,
  payment_status TEXT NOT NULL CHECK (
    payment_status IN ('PUNTUAL', 'ATRASO_LEVE', 'MOROSO', 'REFINANCIADO', 'CANCELADO', 'SIN_REPORTE')
  ),
  source_provider_code TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_payment_history_obligation
  ON obligation_payment_history (obligation_id, period DESC);

-- 11. Discrepancias detectadas entre fuentes
CREATE TABLE IF NOT EXISTS report_discrepancies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id UUID NOT NULL REFERENCES consolidated_reports(id) ON DELETE CASCADE,
  dedup_key TEXT NOT NULL,
  entity_name TEXT NOT NULL,
  field_name TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH')),
  provider_a_code TEXT NOT NULL,
  provider_a_value TEXT NOT NULL,
  provider_b_code TEXT NOT NULL,
  provider_b_value TEXT NOT NULL,
  resolution_note TEXT NOT NULL,
  detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_report_discrepancies_report
  ON report_discrepancies (report_id);

-- 12. Registro inmutable de auditoría (Ley N.° 29733 y seguridad)
CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  subject_id UUID REFERENCES credit_subjects(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  outcome TEXT NOT NULL CHECK (outcome IN ('SUCCESS', 'DENIED', 'RATE_LIMITED', 'ERROR')),
  ip_hash TEXT,
  user_agent TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON audit_logs (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_subject_id ON audit_logs (subject_id, created_at DESC);

-- 13. Rate limiting distribuido en PostgreSQL (anti-consultas masivas de DNI)
CREATE TABLE IF NOT EXISTS rate_limit_buckets (
  bucket_key TEXT PRIMARY KEY,
  window_start TIMESTAMPTZ NOT NULL,
  request_count INTEGER NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rate_limit_window ON rate_limit_buckets (window_start);
