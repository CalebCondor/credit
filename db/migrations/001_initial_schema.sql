-- ============================================================================
-- Migración 001: Esquema inicial del Sistema de Historial Crediticio – Perú
-- Motor: Turso / libSQL (SQL directo parametrizado sin ORM)
-- Cumplimiento: Ley N.° 29733 (LPDP), Ley N.° 27489 (CEPIR), Res. SBS 11356-2008
-- ============================================================================

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
);

-- 1. Titulares consultados (DNI cifrado con AES-256-GCM + índice HMAC-SHA256)
CREATE TABLE IF NOT EXISTS credit_subjects (
  id TEXT PRIMARY KEY,
  dni_hmac TEXT NOT NULL UNIQUE,
  dni_encrypted TEXT NOT NULL,
  dni_last4 TEXT NOT NULL,
  full_name_encrypted TEXT,
  sbs_code_encrypted TEXT,
  identity_verified_source TEXT,
  identity_verified_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_credit_subjects_dni_hmac
  ON credit_subjects (dni_hmac);

-- 2. Consentimientos expresos del titular (Ley N.° 29733)
CREATE TABLE IF NOT EXISTS consents (
  id TEXT PRIMARY KEY,
  subject_id TEXT NOT NULL REFERENCES credit_subjects(id) ON DELETE CASCADE,
  requester_hash TEXT NOT NULL,
  holder_full_name_encrypted TEXT NOT NULL,
  purpose TEXT NOT NULL,
  scope_json TEXT NOT NULL,
  consent_version TEXT NOT NULL,
  legal_text_hash TEXT NOT NULL,
  accepted_terms INTEGER NOT NULL DEFAULT 1 CHECK (accepted_terms = 1),
  ip_hash TEXT NOT NULL,
  user_agent TEXT NOT NULL,
  granted_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  revocation_reason TEXT
);

CREATE INDEX IF NOT EXISTS idx_consents_requester_hash
  ON consents (requester_hash, granted_at DESC);

CREATE INDEX IF NOT EXISTS idx_consents_subject_active
  ON consents (subject_id, expires_at);

-- 3. Registro de consultas crediticias ejecutadas
CREATE TABLE IF NOT EXISTS credit_queries (
  id TEXT PRIMARY KEY,
  subject_id TEXT NOT NULL REFERENCES credit_subjects(id) ON DELETE CASCADE,
  consent_id TEXT NOT NULL REFERENCES consents(id) ON DELETE RESTRICT,
  requester_hash TEXT NOT NULL,
  report_period TEXT NOT NULL,
  query_mode TEXT NOT NULL CHECK (query_mode IN ('LIVE_ADAPTERS', 'TITULAR_INGESTION', 'HYBRID')),
  status TEXT NOT NULL CHECK (
    status IN ('COMPLETED', 'PARTIAL', 'NO_CONFIGURED_PROVIDERS', 'FAILED')
  ),
  providers_requested_json TEXT NOT NULL,
  providers_succeeded_json TEXT NOT NULL,
  providers_unconfigured_json TEXT NOT NULL,
  providers_failed_json TEXT NOT NULL,
  summary_message TEXT,
  executed_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_credit_queries_requester
  ON credit_queries (requester_hash, executed_at DESC);

CREATE INDEX IF NOT EXISTS idx_credit_queries_subject
  ON credit_queries (subject_id, executed_at DESC);

-- 4. Snapshots individuales por fuente (trazabilidad e integridad)
CREATE TABLE IF NOT EXISTS provider_snapshots (
  id TEXT PRIMARY KEY,
  query_id TEXT NOT NULL REFERENCES credit_queries(id) ON DELETE CASCADE,
  subject_id TEXT NOT NULL REFERENCES credit_subjects(id) ON DELETE CASCADE,
  provider_code TEXT NOT NULL,
  provider_name TEXT NOT NULL,
  data_origin TEXT NOT NULL CHECK (data_origin IN ('OFFICIAL', 'PRIVATE', 'HISTORICAL')),
  status TEXT NOT NULL CHECK (
    status IN ('SUCCESS', 'NOT_CONFIGURED', 'ERROR', 'NO_DATA', 'UNAUTHORIZED')
  ),
  provider_scale_label TEXT,
  provider_score_raw TEXT,
  provider_rating_raw TEXT,
  report_period TEXT NOT NULL,
  source_updated_at TEXT,
  raw_payload_encrypted TEXT,
  error_message TEXT,
  fetched_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_provider_snapshots_query
  ON provider_snapshots (query_id);

-- 5. Informe crediticio consolidado (salida del Motor de Consolidación)
CREATE TABLE IF NOT EXISTS consolidated_reports (
  id TEXT PRIMARY KEY,
  query_id TEXT NOT NULL UNIQUE REFERENCES credit_queries(id) ON DELETE CASCADE,
  subject_id TEXT NOT NULL REFERENCES credit_subjects(id) ON DELETE CASCADE,
  report_period TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'PEN',
  total_debt REAL NOT NULL DEFAULT 0,
  overdue_debt REAL NOT NULL DEFAULT 0,
  refinanced_debt REAL NOT NULL DEFAULT 0,
  available_credit_lines REAL NOT NULL DEFAULT 0,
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
  last_source_update TEXT,
  generated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_consolidated_reports_subject_period
  ON consolidated_reports (subject_id, report_period DESC, generated_at DESC);

-- 6. Obligaciones consolidadas (deduplicadas con procedencia explícita)
CREATE TABLE IF NOT EXISTS credit_obligations (
  id TEXT PRIMARY KEY,
  report_id TEXT NOT NULL REFERENCES consolidated_reports(id) ON DELETE CASCADE,
  dedup_key TEXT NOT NULL,
  entity_canonical_code TEXT NOT NULL,
  entity_name TEXT NOT NULL,
  credit_type TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'PEN',
  original_amount REAL,
  current_balance REAL NOT NULL DEFAULT 0,
  overdue_amount REAL NOT NULL DEFAULT 0,
  monthly_installment REAL,
  status TEXT NOT NULL CHECK (
    status IN ('VIGENTE', 'VENCIDO', 'REFINANCIADO', 'JUDICIAL', 'CASTIGADO', 'CANCELADO')
  ),
  contracted_at TEXT,
  due_at TEXT,
  days_overdue INTEGER NOT NULL DEFAULT 0,
  sbs_classification TEXT NOT NULL CHECK (
    sbs_classification IN ('NORMAL', 'CPP', 'DEFICIENTE', 'DUDOSO', 'PERDIDA', 'SIN_CALIFICACION')
  ),
  provider_rating_raw TEXT,
  provider_scale_raw TEXT,
  primary_provider_code TEXT NOT NULL,
  contributing_providers_json TEXT NOT NULL,
  data_origin TEXT NOT NULL CHECK (data_origin IN ('OFFICIAL', 'PRIVATE', 'HISTORICAL')),
  source_updated_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_credit_obligations_report
  ON credit_obligations (report_id);

-- 7. Historial mensual de pagos por obligación
CREATE TABLE IF NOT EXISTS obligation_payment_history (
  id TEXT PRIMARY KEY,
  obligation_id TEXT NOT NULL REFERENCES credit_obligations(id) ON DELETE CASCADE,
  period TEXT NOT NULL,
  sbs_classification TEXT NOT NULL CHECK (
    sbs_classification IN ('NORMAL', 'CPP', 'DEFICIENTE', 'DUDOSO', 'PERDIDA', 'SIN_CALIFICACION')
  ),
  days_overdue INTEGER NOT NULL DEFAULT 0,
  balance REAL NOT NULL DEFAULT 0,
  payment_status TEXT NOT NULL CHECK (
    payment_status IN ('PUNTUAL', 'ATRASO_LEVE', 'MOROSO', 'REFINANCIADO', 'CANCELADO', 'SIN_REPORTE')
  ),
  source_provider_code TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_payment_history_obligation
  ON obligation_payment_history (obligation_id, period DESC);

-- 8. Discrepancias detectadas entre fuentes
CREATE TABLE IF NOT EXISTS report_discrepancies (
  id TEXT PRIMARY KEY,
  report_id TEXT NOT NULL REFERENCES consolidated_reports(id) ON DELETE CASCADE,
  dedup_key TEXT NOT NULL,
  entity_name TEXT NOT NULL,
  field_name TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH')),
  provider_a_code TEXT NOT NULL,
  provider_a_value TEXT NOT NULL,
  provider_b_code TEXT NOT NULL,
  provider_b_value TEXT NOT NULL,
  resolution_note TEXT NOT NULL,
  detected_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_report_discrepancies_report
  ON report_discrepancies (report_id);

-- 9. Registro inmutable de auditoría (Ley N.° 29733 y seguridad)
CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  requester_hash TEXT,
  subject_id TEXT REFERENCES credit_subjects(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  outcome TEXT NOT NULL CHECK (outcome IN ('SUCCESS', 'DENIED', 'RATE_LIMITED', 'ERROR')),
  ip_hash TEXT,
  user_agent TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_requester
  ON audit_logs (requester_hash, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at
  ON audit_logs (created_at DESC);

-- 10. Rate limiting distribuido en Turso (anti-consultas masivas de DNI)
CREATE TABLE IF NOT EXISTS rate_limit_buckets (
  bucket_key TEXT PRIMARY KEY,
  window_start TEXT NOT NULL,
  request_count INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_limit_window
  ON rate_limit_buckets (window_start);
