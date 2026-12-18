import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import type { Project } from "@/lib/types";
import { ago, hostOf } from "@/lib/repo";

const STATUS: Record<Project["status"], string> = {
  inbox: "Shelf",
  building: "In progress",
  ready: "Ready",
  shipped: "Shipped",
};

export function RepoRow({ project, emphasis = false }: { project: Project; emphasis?: boolean }) {
  const live = hostOf(project.homepage);
  return (
    <Link
      to="/projects/$slug"
      params={{ slug: project.slug }}
      className="flex min-h-16 items-start gap-3 border-b border-line py-4"
    >
      <span className={emphasis ? "mt-1 h-10 w-1 shrink-0 bg-copper" : "mt-1 h-10 w-1 shrink-0 bg-line"} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-3">
          <span className="truncate text-base font-medium">{project.name}</span>
          <span className="shrink-0 font-mono text-xs text-muted">{STATUS[project.status]}</span>
        </span>
        <span className="mt-1 block truncate text-sm text-muted">
          {project.description || "No description on GitHub."}
        </span>
        <span className="mt-2 flex flex-wrap gap-x-3 gap-y-1 font-mono text-xs text-muted">
          <span>{project.language || "No language"}</span>
          <When iso={project.pushedAt} />
          <span>{project.openIssues} open</span>
          {live ? <span>{live}</span> : <span>No homepage</span>}
          {project.visibility === "private" ? <span>Private</span> : null}
        </span>
      </span>
    </Link>
  );
}

function When({ iso }: { iso: string }) {
  const [text, setText] = useState(iso.slice(0, 10));
  useEffect(() => {
    setText(ago(iso));
  }, [iso]);
  return <span>{text}</span>;
}
