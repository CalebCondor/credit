import Link from "next/link";
import {
  ClipboardCheck,
  Database,
  History,
  LayoutDashboard,
  SearchCheck,
  ShieldCheck,
} from "lucide-react";

interface AppShellProps {
  activePath: string;
  children: React.ReactNode;
}

const NAV_ITEMS = [
  { href: "/", label: "Consultar DNI", icon: SearchCheck },
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/historial", label: "Historial", icon: History },
  { href: "/proveedores", label: "Fuentes y APIs", icon: Database },
  { href: "/auditoria", label: "Ley 29733 y Auditoría", icon: ClipboardCheck },
];

export function AppShell({ activePath, children }: AppShellProps) {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            <Link href="/" className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-lg bg-slate-900 text-white flex items-center justify-center shadow-xs">
                <ShieldCheck className="h-5 w-5 text-emerald-400" />
              </div>
              <div className="leading-tight">
                <span className="font-semibold text-slate-900 tracking-tight block text-sm">
                  CréditoPE
                </span>
                <span className="text-[11px] text-slate-500 block">
                  Historial Crediticio por DNI · Perú
                </span>
              </div>
            </Link>

            <nav className="hidden md:flex items-center gap-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive =
                  item.href === "/"
                    ? activePath === "/" || activePath === "/consultar"
                    : activePath === item.href ||
                      activePath.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                      isActive
                        ? "bg-slate-900 text-white"
                        : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-semibold text-emerald-800">
            Consulta directa sin cuenta · Ley N.° 29733
          </span>
        </div>

        <nav className="md:hidden border-t border-slate-100 px-3 py-2 flex items-center gap-1 overflow-x-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive =
              item.href === "/"
                ? activePath === "/" || activePath === "/consultar"
                : activePath === item.href ||
                  activePath.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                  isActive
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </Link>
            );
          })}
        </nav>
      </header>

      <main className="flex-1 mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 py-6">
        {children}
      </main>

      <footer className="border-t border-slate-200 bg-white py-4">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            Cumplimiento Ley N.° 29733 (LPDP) · Ley N.° 27489 (CEPIR) · Res. SBS N.° 11356-2008
          </span>
          <span>Cifrado AES-256-GCM en reposo · Sin scraping ni datos simulados</span>
        </div>
      </footer>
    </div>
  );
}
