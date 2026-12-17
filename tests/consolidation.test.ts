import assert from "node:assert/strict";
import test from "node:test";
import { dniSchema } from "../src/schemas/credit.schema";
import {
  canonicalizeEntity,
  consolidatePersonalDocuments,
} from "../src/services/consolidation.service";
import type { ImportedDocumentWithObligations } from "../src/types/credit";

test("dniSchema valida correctamente DNIs peruanos de 8 dígitos", () => {
  assert.equal(dniSchema.safeParse("45821930").success, true);
  assert.equal(dniSchema.safeParse("1234567").success, false);
  assert.equal(dniSchema.safeParse("00000000").success, false);
});

test("canonicalizeEntity normaliza entidades financieras peruanas", () => {
  assert.equal(canonicalizeEntity("Banco de Crédito del Perú").code, "BCP");
  assert.equal(canonicalizeEntity("BCP").code, "BCP");
  assert.equal(canonicalizeEntity("CMAC Arequipa").code, "CAJA_AREQUIPA");
});

test("consolidatePersonalDocuments deduplica reportes distintos, conserva NO_DETERMINADO y detecta diferencias", () => {
  const docs: ImportedDocumentWithObligations[] = [
    {
      id: "doc-sbs-nov",
      subjectId: "sub-1",
      consentId: "con-1",
      fileName: "reporte-sbs-nov.pdf",
      mimeType: "application/pdf",
      fileSizeBytes: 12000,
      fileSha256: "sha-sbs-nov",
      extractionMethod: "PDF_TEXT",
      sourceType: "SBS",
      sourceLabel: "Reporte de Deudas SBS",
      documentIssuedAt: "2026-11-30",
      sourceUpdatedAt: "2026-11-30T00:00:00.000Z",
      reportPeriod: "2026-11",
      dniMatchStatus: "MATCHED",
      providerScaleLabel: "SBS 0–4",
      providerScoreRaw: null,
      providerRatingRaw: "Normal",
      availableCreditLines: 10000,
      obligationsCount: 2,
      createdAt: "2026-12-01T10:00:00.000Z",
      obligations: [
        {
          id: "ob-1",
          documentId: "doc-sbs-nov",
          subjectId: "sub-1",
          entityCanonicalCode: "BCP",
          entityName: "Banco de Crédito del Perú (BCP)",
          creditType: "Tarjeta de Crédito",
          currency: "PEN",
          originalAmount: null,
          currentBalance: 3200,
          overdueAmount: null,
          monthlyInstallment: null,
          status: "NO_DETERMINADO",
          contractedAt: null,
          dueAt: null,
          daysOverdue: null,
          sbsClassification: "NORMAL",
          providerRatingRaw: "Normal",
          providerScaleRaw: "SBS 0–4",
          accountReference: null,
          sourceReference: "reporte-sbs-nov.pdf · Línea 12",
          paymentHistory: [],
          createdAt: "2026-12-01T10:00:00.000Z",
        },
        {
          id: "ob-2",
          documentId: "doc-sbs-nov",
          subjectId: "sub-1",
          entityCanonicalCode: "INTERBANK",
          entityName: "Interbank",
          creditType: "Préstamo Personal",
          currency: "PEN",
          originalAmount: 10000,
          currentBalance: 5000,
          overdueAmount: 500,
          monthlyInstallment: 450,
          status: "VENCIDO",
          contractedAt: "2025-01-10",
          dueAt: "2027-01-10",
          daysOverdue: 18,
          sbsClassification: "CPP",
          providerRatingRaw: "CPP",
          providerScaleRaw: "SBS 0–4",
          accountReference: null,
          sourceReference: "reporte-sbs-nov.pdf · Línea 13",
          paymentHistory: [],
          createdAt: "2026-12-01T10:00:00.000Z",
        },
      ],
    },
    {
      id: "doc-eq-nov",
      subjectId: "sub-1",
      consentId: "con-1",
      fileName: "equifax-nov.png",
      mimeType: "image/png",
      fileSizeBytes: 54000,
      fileSha256: "sha-eq-nov",
      extractionMethod: "IMAGE_OCR",
      sourceType: "EQUIFAX_INFOCORP",
      sourceLabel: "Reporte Equifax / Infocorp",
      documentIssuedAt: "2026-11-28",
      sourceUpdatedAt: "2026-11-28T00:00:00.000Z",
      reportPeriod: "2026-11",
      dniMatchStatus: "MATCHED",
      providerScaleLabel: "Escala Equifax / Infocorp",
      providerScoreRaw: "685",
      providerRatingRaw: "Ámbar",
      availableCreditLines: null,
      obligationsCount: 1,
      createdAt: "2026-12-01T10:05:00.000Z",
      obligations: [
        {
          id: "ob-3",
          documentId: "doc-eq-nov",
          subjectId: "sub-1",
          entityCanonicalCode: "BCP",
          entityName: "Banco de Crédito del Perú (BCP)",
          creditType: "TC Revolvente",
          currency: "PEN",
          originalAmount: 6000,
          currentBalance: 3550, // Diferencia de saldo respecto a SBS (3200)
          overdueAmount: null,
          monthlyInstallment: null,
          status: "NO_DETERMINADO",
          contractedAt: null,
          dueAt: null,
          daysOverdue: null,
          sbsClassification: "NORMAL",
          providerRatingRaw: "Normal",
          providerScaleRaw: "Equifax",
          accountReference: null,
          sourceReference: "equifax-nov.png · Línea 4",
          paymentHistory: [],
          createdAt: "2026-12-01T10:05:00.000Z",
        },
      ],
    },
  ];

  const bundle = consolidatePersonalDocuments({
    subjectId: "sub-1",
    dniMasked: "••••1930",
    holderFullName: "TITULAR DE PRUEBA",
    documents: docs,
  });

  // 3 registros crudos -> 2 obligaciones consolidadas (BCP deduplicada sin doble conteo)
  assert.equal(bundle.obligations.length, 2);
  assert.equal(bundle.deduplicatedCount, 1);
  assert.equal(bundle.totalDebt, 8200); // 3200 (SBS prioridad) + 5000 (Interbank)
  assert.equal(bundle.overdueDebt, 500);
  assert.equal(bundle.activeCreditsCount, 1); // Solo Interbank tiene estado probado VENCIDO
  assert.equal(bundle.undeterminedCreditsCount, 1); // BCP sigue NO_DETERMINADO (no se asume)
  assert.equal(bundle.discrepancies.length, 1);
  assert.equal(bundle.discrepancies[0].fieldName, "current_balance");
  assert.equal(bundle.providerRatings.length, 2);
});
