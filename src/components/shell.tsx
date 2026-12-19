import { useEffect, type ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { FolderGit2, LayoutDashboard, Settings, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/cn";
import { useHubStore } from "@/lib/hub-store";

const NAV = [
  { to: "/", label: "Hub", icon: LayoutDashboard },
  { to: "/projects", label: "Repos", icon: FolderGit2 },
  { to: "/settings", label: "Setup", icon: Settings },
  { to: "/emo", label: "emo", icon: ShieldCheck },
] as const;

function NavLinks({ onDark }: { onDark?: boolean }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  return (
    <nav className="flex flex-col gap-1">
      {NAV.map((item) => {
        const active = item.to === "/" ? pathname === "/" : pathname.startsWith(item.to);
        const Icon = item.icon;
        return (
          <Link
            key={item.to}
            to={item.to}
            className={cn(
              "flex min-h-11 items-center gap-3 px-3 text-sm",
              onDark
                ? active
                  ? "bg-rail-2 text-rail-fg"
                  : "text-rail-muted hover:bg-rail-2 hover:text-rail-fg"
                : active
                  ? "bg-paper-2 text-ink"
                  : "text-muted hover:bg-paper-2 hover:text-ink",
            )}
          >
            <Icon className="size-4" aria-hidden="true" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const owner = useHubStore((state) => state.owner);
  const count = useHubStore((state) => state.projects.length);

  useEffect(() => {
    void useHubStore.persist
      .rehydrate()
      .catch(() => undefined)
      .finally(() => {
        useHubStore.getState().setHydrated(true);
      });
  }, []);

  return (
    <div className="min-h-dvh bg-paper text-ink">
      <header className="sticky top-0 z-20 flex items-center justify-between bg-rail px-4 py-3 text-rail-fg md:hidden">
        <Link to="/" className="flex items-center gap-3">
          <Mark />
          <span className="text-sm font-semibold tracking-tight">MyHub Pro</span>
        </Link>
        <span className="font-mono text-xs text-rail-muted">{count} repos</span>
      </header>

      <div className="md:grid md:grid-cols-[15rem_minmax(0,1fr)]">
        <aside className="sticky top-0 hidden h-dvh flex-col border-r border-rail-line bg-rail text-rail-fg md:flex">
          <Link to="/" className="flex items-center gap-3 px-4 py-5">
            <Mark />
            <span>
              <span className="block text-sm font-semibold tracking-tight">MyHub Pro</span>
              <span className="block font-mono text-xs text-rail-muted">Finish the repo</span>
            </span>
          </Link>
          <div className="px-2">
            <NavLinks onDark />
          </div>
          <div className="mt-auto border-t border-rail-line px-4 py-4">
            <p className="font-mono text-xs tracking-wide text-rail-muted uppercase">GitHub</p>
            <p className="mt-1 truncate text-sm">{owner}</p>
          </div>
        </aside>
        <div className="min-w-0 pb-20 md:pb-0">{children}</div>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-t border-line bg-paper md:hidden">
        {NAV.map((item) => (
          <MobileItem key={item.to} to={item.to} label={item.label} icon={item.icon} />
        ))}
      </nav>
    </div>
  );
}

function MobileItem({
  to,
  label,
  icon: Icon,
}: {
  to: "/" | "/projects" | "/settings" | "/emo";
  label: string;
  icon: typeof LayoutDashboard;
}) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const active = to === "/" ? pathname === "/" : pathname.startsWith(to);
  return (
    <Link
      to={to}
      className={cn(
        "flex min-h-14 flex-col items-center justify-center gap-1 text-xs",
        active ? "text-copper-deep" : "text-muted",
      )}
    >
      <Icon className="size-4" aria-hidden="true" />
      {label}
    </Link>
  );
}

function Mark() {
  return (
    <span className="grid size-8 place-items-center bg-copper-deep font-mono text-xs font-medium text-paper">
      MH
    </span>
  );
}
