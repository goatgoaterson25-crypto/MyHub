import { useMemo, useState } from "react";
import { useHubStore } from "@/lib/hub-store";
import type { MemoryCategory, Project } from "@/lib/types";
import { Field, inputClass } from "./ui";

const cats: MemoryCategory[] = ["decision","architecture","bug","fix","progress","note"];

export function ProjectBrain({ project }: { project: Project }) {
  const memories = project.memories ?? [];
  const add = useHubStore(s => s.addMemory);
  const remove = useHubStore(s => s.removeMemory);
  const [query,setQuery] = useState("");
  const [filter,setFilter] = useState("all");
  const [category,setCategory] = useState<MemoryCategory>("note");
  const [title,setTitle] = useState("");
  const [content,setContent] = useState("");
  const results = useMemo(() => memories.filter(m =>
    (filter === "all" || m.category === filter) &&
    (!query.trim() || `${m.title} ${m.content} ${m.category}`.toLowerCase().includes(query.trim().toLowerCase()))
  ).sort((a,b) => Date.parse(b.at)-Date.parse(a.at)),[memories,query,filter]);

  function save() {
    if (!title.trim() || !content.trim()) return;
    add(project.slug,{category,title:title.trim(),content:content.trim()});
    setTitle(""); setContent("");
  }

  return <div className="grid gap-6">
    <section>
      <p className="font-mono text-xs tracking-widest text-muted uppercase">Project knowledge base</p>
      <h2 className="mt-2 text-2xl font-semibold">Project Brain</h2>
      <p className="mt-2 text-sm text-muted">Persistent knowledge for {project.fullName}, stored separately for this project.</p>
      <p className="mt-3 text-sm text-muted">{memories.length} saved memories</p>
    </section>
    <section className="grid gap-3 border border-line p-4">
      <h3 className="font-semibold">Save a memory</h3>
      <Field label="Category">
        <select className={inputClass} value={category} onChange={e=>setCategory(e.target.value as MemoryCategory)}>
          {cats.map(c=><option key={c} value={c}>{c}</option>)}
        </select>
      </Field>
      <Field label="Title">
        <input className={inputClass} value={title} maxLength={160} onChange={e=>setTitle(e.target.value)} placeholder="What should MyHub remember?" />
      </Field>
      <Field label="Details">
        <textarea className={`${inputClass} min-h-28 py-3`} value={content} maxLength={12000} onChange={e=>setContent(e.target.value)} placeholder="Decision, context, fix, or progress..." />
      </Field>
      <button className="rounded-lg border border-line px-4 py-2 disabled:opacity-40" onClick={save} disabled={!title.trim()||!content.trim()}>Save memory</button>
    </section>
    <section className="grid gap-3">
      <h3 className="text-lg font-semibold">Search project knowledge</h3>
      <input className={inputClass} value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search memories..." />
      <select className={inputClass} value={filter} onChange={e=>setFilter(e.target.value)}>
        <option value="all">All categories</option>
        {cats.map(c=><option key={c} value={c}>{c}</option>)}
      </select>
      {results.length ? results.map(m=><article key={m.id} className="border border-line p-4">
        <div className="flex justify-between gap-3">
          <div><p className="font-mono text-xs text-muted uppercase">{m.category} · {new Date(m.at).toLocaleString()}</p><h4 className="mt-1 font-semibold">{m.title}</h4></div>
          <button className="text-sm text-muted underline" onClick={()=>remove(project.slug,m.id)}>Delete</button>
        </div>
        <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed">{m.content}</p>
      </article>) : <p className="border border-dashed border-line p-4 text-sm text-muted">{memories.length?"No matching memories.":"No memories yet. Save a decision or run an audit to start."}</p>}
    </section>
  </div>;
}
