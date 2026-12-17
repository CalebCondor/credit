-- ============================================================================
-- Migración 002: Arquitectura Personal basada en Documentos del Titular
-- Sin dependencias B2B. Soporta PDF, imágenes (OCR), detección de duplicados
-- por SHA-256, trazabilidad documental y estado NO_DETERMINADO (sin asumir).
-- ============================================================================

CREATE TABLE IF NOT EXISTS imported_documents (
  id TEXT PRIMARY KEY,
  subject_id TEXT NOT NULL REFERENCES credit_subjects(id) ON DELETE CASCADE,
  consent_id TEXT NOT NULL REFERENCES consents(id) ON DELETE RESTRICT,
  requester_hash TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size_bytes INTEGER NOT NULL,
  file_sha256 TEXT NOT NULL,
  extraction_method TEXT NOT NULL CHECK (
    extraction_method IN ('PDF_TEXT', 'IMAGE_OCR', 'COPIED_TEXT', 'MANUAL_FORM')
  ),
  source_type TEXT NOT NULL CHECK (
    source_type IN (
      'SBS',
      'EQUIFAX_INFOCORP',
      'SENTINEL',
      'BANK_STATEMENT',
      'LOAN_CARD_REPORT',
      'OTHER_FINANCIAL'
    )
  ),
  source_label TEXT NOT NULL,
  document_issued_at TEXT,
  source_updated_at TEXT,
  report_period TEXT NOT NULL,
  dni_match_status TEXT NOT NULL CHECK (
    dni_match_status IN ('MATCHED', 'NOT_FOUND_IN_DOC', 'DECLARED_MANUAL')
  ),
  provider_scale_label TEXT,
  provider_score_raw TEXT,
  provider_rating_raw TEXT,
  available_credit_lines REAL,
  extracted_text_encrypted TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (subject_id, file_sha256)
);

CREATE INDEX IF NOT EXISTS idx_imported_documents_requester
  ON imported_documents (requester_hash, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_imported_documents_subject_period
  ON imported_documents (subject_id, report_period DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS document_obligations (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES imported_documents(id) ON DELETE CASCADE,
  subject_id TEXT NOT NULL REFERENCES credit_subjects(id) ON DELETE CASCADE,
  entity_canonical_code TEXT NOT NULL,
  entity_name TEXT NOT NULL,
  credit_type TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'PEN',
  original_amount REAL,
  current_balance REAL NOT NULL,
  overdue_amount REAL,
  monthly_installment REAL,
  status TEXT NOT NULL CHECK (
    status IN (
      'VIGENTE',
      'VENCIDO',
      'REFINANCIADO',
      'JUDICIAL',
      'CASTIGADO',
      'CANCELADO',
      'NO_DETERMINADO'
    )
  ),
  contracted_at TEXT,
  due_at TEXT,
  days_overdue INTEGER,
  sbs_classification TEXT NOT NULL CHECK (
    sbs_classification IN (
      'NORMAL',
      'CPP',
      'DEFICIENTE',
      'DUDOSO',
      'PERDIDA',
      'SIN_CALIFICACION'
    )
  ),
  provider_rating_raw TEXT,
  provider_scale_raw TEXT,
  account_reference TEXT,
  source_reference TEXT NOT NULL,
  payment_history_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_document_obligations_document
  ON document_obligations (document_id);

CREATE INDEX IF NOT EXISTS idx_document_obligations_subject
  ON document_obligations (subject_id);
