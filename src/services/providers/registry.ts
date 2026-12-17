import "server-only";
import type { ProviderCode, ProviderMetadata } from "@/types/credit";
import type { CreditProviderAdapter } from "./base.adapter";
import { EquifaxInfocorpAdapter } from "./equifax.adapter";
import { ReniecIdentityAdapter } from "./reniec.adapter";
import { SbsOfficialAdapter } from "./sbs.adapter";
import { SentinelExperianAdapter } from "./sentinel.adapter";
import { XchangeCclAdapter } from "./xchange.adapter";

const adapters: CreditProviderAdapter[] = [
  new SbsOfficialAdapter(),
  new EquifaxInfocorpAdapter(),
  new SentinelExperianAdapter(),
  new XchangeCclAdapter(),
  new ReniecIdentityAdapter(),
];

const adapterMap = new Map<ProviderCode, CreditProviderAdapter>(
  adapters.map((adapter) => [adapter.code, adapter])
);

export function getAllProviderAdapters(): CreditProviderAdapter[] {
  return adapters;
}

export function getProviderAdapter(
  code: ProviderCode
): CreditProviderAdapter | undefined {
  return adapterMap.get(code);
}

export function listProviderStatuses(): ProviderMetadata[] {
  return adapters.map((adapter) => adapter.getMetadata());
}
