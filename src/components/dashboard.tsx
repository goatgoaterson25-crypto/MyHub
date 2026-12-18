import { useMemo, useState } from "react";
import { isLive, isRecent } from "@/lib/repo";
import { useHubStore } from "@/lib/hub-store";
import { RepoRow } from "./repo-row";
import { SyncControls } from "./sync-controls";

export function Dashboard() {
  const projects = useHubStore((state) => state.projects);
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return projects;
    return projects.filter((project) =>
      `${project.name} ${project.description} ${project.language ?? ""}`.toLowerCase().includes(needle),
    );
  }, [projects, query]);
  const activeCount = projects.filter((project) => !isLive(project) && isRecent(project.pushedAt)).length;
  const liveCount = projects.filter((project) => isLive(project)).length;
  const active = filtered.filter((project) => !isLive(project) && isRecent(project.pushedAt));
  const live = filtered.filter((project) => isLive(project));
  const shelf = filtered.filter((project) => !isLive(project) && !isRecent(project.pushedAt));
  const openIssues = projects.reduce((sum, project) => sum + project.openIssues, 0);

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 md:px-8 md:py-10">
      <p className="font-mono text-xs tracking-widest text-muted uppercase">Repository control</p>
      <h1 className="mt-2 max-w-xl text-3xl font-semibold tracking-tight">Finish what is already on GitHub.</h1>
      <p className="mt-3 max-w-2xl text-base text-muted">
        {projects.length} repositories in this hub. {liveCount} already publish a homepage.{" "}
        {activeCount} moved recently and still have no live URL. Jailbreak and chatwithme stay here to be
        audited and finished, not replaced.
      </p>

      <dl className="mt-8 grid grid-cols-3 border-y border-line">
        <Stat label="Repos" value={String(projects.length)} />
        <Stat label="Live URLs" value={String(live.length)} />
        <Stat label="Open issues" value={String(openIssues)} />
      </dl>

      <div className="mt-6">
        <SyncControls />
      </div>

      <label className="mt-6 block">
        <span className="sr-only">Filter repositories</span>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Filter by name, language, or description"
          className="min-h-11 w-full border border-line bg-paper px-3 text-base outline-none placeholder:text-muted focus:border-copper"
        />
      </label>

      <Section title="Active, not live" count={active.length} />
      {active.length ? active.map((project) => <RepoRow key={project.fullName} project={project} emphasis />) : <Empty />}

      <Section title="Already has a homepage" count={live.length} />
      {live.map((project) => (
        <RepoRow key={project.fullName} project={project} />
      ))}

      <Section title="Older shelf" count={shelf.length} />
      {shelf.map((project) => (
        <RepoRow key={project.fullName} project={project} />
      ))}
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-1 py-4 md:px-2">
      <dt className="font-mono text-xs tracking-wide text-muted uppercase">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function Section({ title, count }: { title: string; count: number }) {
  return (
    <h2 className="mt-10 flex items-baseline justify-between border-b border-ink pb-2 text-lg font-semibold">
      {title}
      <span className="font-mono text-xs font-normal text-muted tabular-nums">{count}</span>
    </h2>
  );
}

function Empty() {
  return <p className="py-4 text-sm text-muted">Nothing in this lane matches the filter.</p>;
}
