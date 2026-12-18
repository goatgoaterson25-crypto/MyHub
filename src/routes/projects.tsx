import { useMemo, useState } from "react";
import { createFileRoute, Outlet, useRouterState } from "@tanstack/react-router";
import { AddRepoForm } from "@/components/project-workspace";
import { RepoRow } from "@/components/repo-row";
import { SyncControls } from "@/components/sync-controls";
import { useHubStore } from "@/lib/hub-store";

export const Route = createFileRoute("/projects")({
  component: ProjectsPage,
});

function ProjectsPage() {
  const projects = useHubStore((state) => state.projects);
  const [query, setQuery] = useState("");
  const [lane, setLane] = useState<"all" | "building" | "issues">("all");
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return projects.filter((project) => {
      if (lane === "building" && project.status !== "building") return false;
      if (lane === "issues" && project.openIssues < 1) return false;
      if (!needle) return true;
      return `${project.name} ${project.description} ${project.language ?? ""}`
        .toLowerCase()
        .includes(needle);
    });
  }, [lane, projects, query]);

  if (pathname !== "/projects" && pathname !== "/projects/") return <Outlet />;

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 md:px-8 md:py-10">
      <p className="font-mono text-xs tracking-widest text-muted uppercase">All repositories</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">Every repo you can finish from here.</h1>
      <p className="mt-3 max-w-2xl text-muted">
        Open one to audit it, write the handoff, and keep the todos. New work starts by adding the existing GitHub URL, not by scaffolding a twin.
      </p>
      <div className="mt-6">
        <SyncControls />
      </div>
      <div className="mt-4">
        <AddRepoForm />
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {(
          [
            ["all", "All"],
            ["building", "In progress"],
            ["issues", "Has issues"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setLane(id)}
            className={
              lane === id
                ? "min-h-11 bg-ink px-3 text-sm text-paper"
                : "min-h-11 border border-line px-3 text-sm"
            }
          >
            {label}
          </button>
        ))}
      </div>
      <label className="mt-3 block">
        <span className="sr-only">Filter</span>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Filter"
          className="min-h-11 w-full border border-line bg-paper px-3 text-base outline-none placeholder:text-muted"
        />
      </label>
      <div className="mt-2">
        {visible.length ? (
          visible.map((project) => <RepoRow key={project.fullName} project={project} emphasis={project.status === "building"} />)
        ) : (
          <p className="py-6 text-sm text-muted">No repositories match.</p>
        )}
      </div>
    </main>
  );
}
