import { createFileRoute } from "@tanstack/react-router";
import { ProjectWorkspace } from "@/components/project-workspace";

export const Route = createFileRoute("/projects/$slug")({
  component: ProjectRoute,
});

function ProjectRoute() {
  const { slug } = Route.useParams();
  return <ProjectWorkspace slug={decodeURIComponent(slug)} />;
}
