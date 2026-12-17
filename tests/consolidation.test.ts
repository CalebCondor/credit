import assert from "node:assert/strict";
import test from "node:test";
import { dniSchema } from "../src/schemas/credit.schema";
import {
  canonicalizeEntity,
  computePeriodComparison,
  consolidateProviderSnapshots,
} from "../src/services/consolidation.service";
import type { ProviderSnapshotResult } from "../src/types/credit";

test("dniSchema valida correctamente DNIs peruanos de 8 dígitos", () => {
  assert.equal(dniSchema.safeParse("45821930").success, true);
  assert.equal(dniSchema.safeParse("1234567").success, false);
  assert.equal(dniSchema.safeParse("123456789").success, false);
  assert.equal(dniSchema.safeParse("1234567A").success, false);
  assert.equal(dniSchema.safeParse("00000000").success, false);
});

test("canonicalizeEntity normaliza alias de entidades financieras peruanas", () => {
  assert.equal(canonicalizeEntity("Banco de Crédito del Perú").code, "BCP");
  assert.equal(canonicalizeEntity("BCP").code, "BCP");
  assert.equal(canonicalizeEntity("Banco Continental BBVA").code, "BBVA");
  assert.equal(canonicalizeEntity("CMAC Arequipa").code, "CAJA_AREQUIPA");
});

test("consolidateProviderSnapshots deduplica obligaciones, detecta discrepancias y evita doble conteo", () => {
  const snapshots: ProviderSnapshotResult[] = [
    {
      providerCode: "SBS_OFFICIAL",
      providerName: "SBS Oficial",
      dataOrigin: "OFFICIAL",
      status: "SUCCESS",
      reportPeriod: "2026-11",
      sourceUpdatedAt: "2026-11-30T10:00:00.000Z",
      providerScaleLabel: "SBS 0-4",
      providerScoreRaw: null,
      providerRatingRaw: "Normal",
      availableCreditLines: 12000,
      obligations: [
        {
          entityName: "BANCO DE CREDITO DEL PERU",
          creditType: "Tarjeta de Crédito",
          currency: "PEN",
          originalAmount: null,
          currentBalance: 3500,
          overdueAmount: 0,
          monthlyInstallment: 420,
          status: "VIGENTE",
          contractedAt: "2024-03-10",
          dueAt: null,
          daysOverdue: 0,
          sbsClassification: "NORMAL",
          providerRatingRaw: "0 - Normal",
          providerScaleRaw: "SBS 0-4",
        },
      ],
    },
    {
      providerCode: "EQUIFAX_INFOCORP",
      providerName: "Equifax / Infocorp",
      dataOrigin: "PRIVATE",
      status: "SUCCESS",
      reportPeriod: "2026-11",
      sourceUpdatedAt: "2026-11-28T10:00:00.000Z",
      providerScaleLabel: "Score 1-999",
      providerScoreRaw: "720",
      providerRatingRaw: "Verde",
      availableCreditLines: 10000,
      obligations: [
        {
          entityName: "BCP",
          creditType: "TC Revolvente",
          currency: "PEN",
          originalAmount: 5000,
          currentBalance: 3800, // Discrepancia intencional vs SBS (3500)
          overdueAmount: 0,
          monthlyInstallment: null,
          status: "VIGENTE",
          contractedAt: null,
          dueAt: null,
          daysOverdue: 0,
          sbsClassification: "NORMAL",
          providerRatingRaw: "Normal",
          providerScaleRaw: "Equifax",
        },
        {
          entityName: "Interbank",
          creditType: "Préstamo Personal Consumo",
          currency: "PEN",
          originalAmount: 10000,
          currentBalance: 4000,
          overdueAmount: 650,
          monthlyInstallment: 550,
          status: "VENCIDO",
          contractedAt: "2025-01-15",
          dueAt: "2027-01-15",
          daysOverdue: 22,
          sbsClassification: "CPP",
          providerRatingRaw: "CPP",
          providerScaleRaw: "Equifax",
        },
        {
          entityName: "Caja Arequipa",
          creditType: "Microempresa",
          currency: "PEN",
          originalAmount: 6000,
          currentBalance: 0,
          overdueAmount: 0,
          monthlyInstallment: null,
          status: "CANCELADO",
          contractedAt: "2022-05-01",
          dueAt: "2024-05-01",
          daysOverdue: 0,
          sbsClassification: "NORMAL",
          providerRatingRaw: "Normal",
          providerScaleRaw: "Equifax",
        },
      ],
    },
  ];

  const result = consolidateProviderSnapshots(snapshots);

  // 4 registros crudos -> 3 obligaciones únicas (BCP deduplicada)
  assert.equal(result.obligations.length, 3);
  assert.equal(result.deduplicatedCount, 1);

  // Deuda total = 3500 (prioridad SBS) + 4000 (Interbank) = 7500 (sin contar cancelado ni duplicado)
  assert.equal(result.totalDebt, 7500);
  assert.equal(result.overdueDebt, 650);
  assert.equal(result.availableCreditLines, 12000);
  assert.equal(result.entitiesCount, 3);
  assert.equal(result.activeCreditsCount, 2);
  assert.equal(result.closedCreditsCount, 1);
  assert.equal(result.worstSbsClassification, "CPP");
  assert.equal(result.maxDaysOverdue, 22);

  // Debe detectar discrepancia de saldo en BCP entre SBS y Equifax
  assert.equal(result.discrepancies.length, 1);
  assert.equal(result.discrepancies[0].fieldName, "current_balance");

  // La obligación BCP debe preservar monto original completado desde Equifax y saldo desde SBS
  const bcp = result.obligations.find((o) => o.entityCanonicalCode === "BCP");
  assert.ok(bcp);
  assert.equal(bcp.currentBalance, 3500);
  assert.equal(bcp.originalAmount, 5000);
  assert.deepEqual(bcp.contributingProviders, [
    "SBS_OFFICIAL",
    "EQUIFAX_INFOCORP",
  ]);
});

test("consolidateProviderSnapshots no fabrica datos cuando todos los proveedores están NOT_CONFIGURED", () => {
  const result = consolidateProviderSnapshots([
    {
      providerCode: "SBS_OFFICIAL",
      providerName: "SBS",
      dataOrigin: "OFFICIAL",
      status: "NOT_CONFIGURED",
      reportPeriod: "2026-12",
      sourceUpdatedAt: null,
      providerScaleLabel: null,
      providerScoreRaw: null,
      providerRatingRaw: null,
      availableCreditLines: 0,
      obligations: [],
      errorMessage: "Sin credenciales",
    },
  ]);

  assert.equal(result.obligations.length, 0);
  assert.equal(result.totalDebt, 0);
  assert.equal(result.healthBand, "SIN_DATOS");
  assert.equal(result.worstSbsClassification, "SIN_CALIFICACION");
});

test("computePeriodComparison calcula deltas correctamente entre dos periodos", () => {
  const comparison = computePeriodComparison([
    {
      reportPeriod: "2026-10",
      totalDebt: 10000,
      overdueDebt: 1000,
      refinancedDebt: 0,
      activeCreditsCount: 3,
      closedCreditsCount: 1,
      healthScore: 68,
      worstSbsClassification: "CPP",
    },
    {
      reportPeriod: "2026-11",
      totalDebt: 8500,
      overdueDebt: 0,
      refinancedDebt: 0,
      activeCreditsCount: 2,
      closedCreditsCount: 2,
      healthScore: 92,
      worstSbsClassification: "NORMAL",
    },
  ]);

  assert.ok(comparison);
  assert.equal(comparison.totalDebtDelta, -1500);
  assert.equal(comparison.totalDebtDeltaPct, -15);
  assert.equal(comparison.overdueDebtDelta, -1000);
  assert.equal(comparison.activeCreditsDelta, -1);
  assert.equal(comparison.healthScoreDelta, 24);
});
