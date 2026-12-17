"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatCurrency, SBS_CLASSIFICATION_META } from "@/lib/format";
import type {
  ConsolidatedObligation,
  PeriodEvolutionPoint,
  SbsClassification,
} from "@/types/credit";

interface DashboardChartsProps {
  obligations: ConsolidatedObligation[];
  evolution: PeriodEvolutionPoint[];
  activeCreditsCount: number;
  closedCreditsCount: number;
}

const ENTITY_COLORS = [
  "#0f172a",
  "#0284c7",
  "#059669",
  "#d97706",
  "#7c3aed",
  "#e11d48",
  "#475569",
];

export function DashboardCharts({
  obligations,
  evolution,
  activeCreditsCount,
  closedCreditsCount,
}: DashboardChartsProps) {
  // 1. Distribución de deuda consolidada por entidad financiera
  const entityMap = new Map<string, number>();
  for (const ob of obligations) {
    if (ob.status === "CANCELADO") continue;
    entityMap.set(
      ob.entityName,
      (entityMap.get(ob.entityName) ?? 0) + ob.currentBalance
    );
  }
  const entityData = Array.from(entityMap.entries())
    .map(([name, balance]) => ({
      name: name.length > 22 ? `${name.slice(0, 20)}…` : name,
      fullName: name,
      balance: Math.round(balance * 100) / 100,
    }))
    .sort((a, b) => b.balance - a.balance);

  // 2. Distribución por clasificación SBS (Res. 11356-2008)
  const sbsOrder: SbsClassification[] = [
    "NORMAL",
    "CPP",
    "DEFICIENTE",
    "DUDOSO",
    "PERDIDA",
  ];
  const sbsMap = new Map<SbsClassification, number>();
  for (const ob of obligations) {
    if (ob.status === "CANCELADO") continue;
    sbsMap.set(
      ob.sbsClassification,
      (sbsMap.get(ob.sbsClassification) ?? 0) + ob.currentBalance
    );
  }
  const sbsChartData = sbsOrder
    .map((key) => ({
      key,
      name: SBS_CLASSIFICATION_META[key].shortLabel,
      balance: Math.round((sbsMap.get(key) ?? 0) * 100) / 100,
      color: SBS_CLASSIFICATION_META[key].hex,
    }))
    .filter((d) => d.balance > 0);

  // 3. Créditos activos vs. cancelados
  const statusPieData = [
    { name: "Créditos activos", value: activeCreditsCount, color: "#0f172a" },
    { name: "Créditos cancelados", value: closedCreditsCount, color: "#10b981" },
  ].filter((item) => item.value > 0);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Distribución por entidad */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-slate-900">
            Distribución de deuda por entidad financiera
          </h3>
          <p className="text-xs text-slate-500">
            Saldos vigentes deduplicados expresados en soles (PEN)
          </p>
        </div>

        {entityData.length === 0 ? (
          <EmptyChartState message="Sin obligaciones activas registradas en este periodo." />
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={entityData}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  type="number"
                  tick={{ fontSize: 11, fill: "#475569" }}
                  tickFormatter={(val: number) => `S/ ${val.toLocaleString("es-PE")}`}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={130}
                  tick={{ fontSize: 11, fill: "#334155" }}
                />
                <Tooltip
                  formatter={(value) => [
                    formatCurrency(Number(value ?? 0)),
                    "Saldo consolidado",
                  ]}
                  contentStyle={{
                    borderRadius: "10px",
                    borderColor: "#e2e8f0",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="balance" radius={[0, 6, 6, 0]}>
                  {entityData.map((_, idx) => (
                    <Cell
                      key={idx}
                      fill={ENTITY_COLORS[idx % ENTITY_COLORS.length]}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Evolución histórica de obligaciones */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-slate-900">
            Evolución histórica de obligaciones
          </h3>
          <p className="text-xs text-slate-500">
            Comparativa mensual de deuda total consolidada vs. deuda vencida
          </p>
        </div>

        {evolution.length === 0 ? (
          <EmptyChartState message="Aún no existen periodos históricos suficientes para graficar tendencia." />
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={evolution}
                margin={{ top: 8, right: 16, left: 4, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  dataKey="reportPeriod"
                  tick={{ fontSize: 11, fill: "#475569" }}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: "#475569" }}
                  tickFormatter={(val: number) => `S/ ${val.toLocaleString("es-PE")}`}
                />
                <Tooltip
                  formatter={(value, name) => [
                    formatCurrency(Number(value ?? 0)),
                    name === "totalDebt" ? "Deuda total" : "Deuda vencida",
                  ]}
                  contentStyle={{
                    borderRadius: "10px",
                    borderColor: "#e2e8f0",
                    fontSize: "12px",
                  }}
                />
                <Legend
                  formatter={(val) =>
                    val === "totalDebt" ? "Deuda total" : "Deuda vencida"
                  }
                  wrapperStyle={{ fontSize: "12px" }}
                />
                <Area
                  type="monotone"
                  dataKey="totalDebt"
                  stroke="#0f172a"
                  fill="#cbd5e1"
                  fillOpacity={0.55}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="overdueDebt"
                  stroke="#e11d48"
                  fill="#fecdd3"
                  fillOpacity={0.6}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Distribución por clasificación oficial SBS */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-slate-900">
            Exposición por clasificación oficial SBS
          </h3>
          <p className="text-xs text-slate-500">
            Categorías Res. SBS N.° 11356-2008: Normal, CPP, Deficiente, Dudoso y Pérdida
          </p>
        </div>

        {sbsChartData.length === 0 ? (
          <EmptyChartState message="Sin saldos clasificados en este informe." />
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={sbsChartData}
                margin={{ top: 8, right: 16, left: 4, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#334155" }} />
                <YAxis
                  tick={{ fontSize: 11, fill: "#475569" }}
                  tickFormatter={(val: number) => `S/ ${val.toLocaleString("es-PE")}`}
                />
                <Tooltip
                  formatter={(value) => [
                    formatCurrency(Number(value ?? 0)),
                    "Saldo en categoría",
                  ]}
                  contentStyle={{
                    borderRadius: "10px",
                    borderColor: "#e2e8f0",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="balance" radius={[6, 6, 0, 0]}>
                  {sbsChartData.map((entry) => (
                    <Cell key={entry.key} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Créditos activos vs cancelados */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-slate-900">
            Créditos activos vs. cancelados
          </h3>
          <p className="text-xs text-slate-500">
            Proporción de obligaciones vigentes frente a créditos históricos cancelados
          </p>
        </div>

        {statusPieData.length === 0 ? (
          <EmptyChartState message="Sin créditos registrados para comparar estado." />
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={statusPieData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={56}
                  outerRadius={88}
                  paddingAngle={4}
                >
                  {statusPieData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    borderRadius: "10px",
                    borderColor: "#e2e8f0",
                    fontSize: "12px",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}

function EmptyChartState({ message }: { message: string }) {
  return (
    <div className="h-64 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 flex items-center justify-center px-6 text-center text-xs text-slate-500">
      {message}
    </div>
  );
}
