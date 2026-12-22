import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { INDEXED_OWNER, PUBLIC_INDEX } from "./public-index";
import { toProject } from "./repo";
import type {
  Audit,
  ChatMessage,
  CustomProvider,
  Project,
  ProjectFlags,
  ProjectMemory,
  MemoryCategory,
  RemoteRepo,
  ShipStep,
  Signals,
} from "./types";

type HubState = {
  hydrated: boolean;
  owner: string;
  lastSync: string | null;
  projects: Project[];
  customProviders: CustomProvider[];
  activeProvider: string;
  activeModel: string;
  setHydrated: (value: boolean) => void;
  setOwner: (owner: string) => void;
  setActiveProvider: (provider: string) => void;
  setActiveModel: (model: string) => void;
  mergeRepos: (repos: RemoteRepo[], owner: string) => void;
  addRepo: (repo: RemoteRepo) => void;
  patchProject: (slug: string, patch: Partial<Project>) => void;
  setStatus: (slug: string, status: Project["status"]) => void;
  addTodo: (slug: string, text: string) => void;
  toggleTodo: (slug: string, id: string) => void;
  removeTodo: (slug: string, id: string) => void;
  addSuggestedTodos: (slug: string, texts: string[]) => void;
  setAudit: (slug: string, audit: Audit, signals: Signals | null) => void;
  setSignals: (slug: string, signals: Signals) => void;
  setShip: (slug: string, step: ShipStep, done: boolean) => void;
  pushChat: (slug: string, message: ChatMessage) => void;
  clearChat: (slug: string) => void;
  addMemory: (slug: string, memory: Omit<ProjectMemory, "id" | "at">) => void;
  removeMemory: (slug: string, id: string) => void;
  setFlag: (slug: string, key: keyof ProjectFlags, value: boolean) => void;
  addCustomProvider: (provider: CustomProvider) => void;
  removeCustomProvider: (id: string) => void;
};

function mergeOne(prev: Project | undefined, repo: RemoteRepo): Project {
  if (!prev) return toProject(repo);
  return {
    ...prev,
    ...repo,
    slug: prev.slug,
    status: prev.status,
    notes: prev.notes,
    todos: prev.todos,
    audit: prev.audit,
    signals: prev.signals,
    ship: prev.ship,
    chat: prev.chat,
    memories: prev.memories ?? [],
    fix: prev.fix,
    handoffExtra: prev.handoffExtra,
    flags: prev.flags,
    apk: prev.apk,
  };
}

export const useHubStore = create<HubState>()(
  persist(
    (set) => ({
      hydrated: false,
      owner: INDEXED_OWNER,
      lastSync: null,
      projects: PUBLIC_INDEX.map(toProject),
      customProviders: [],
      activeProvider: "xai",
      activeModel: "grok-4.5",
      setHydrated: (hydrated) => set({ hydrated }),
      setOwner: (owner) => set({ owner }),
      setActiveProvider: (activeProvider) => set({ activeProvider }),
      setActiveModel: (activeModel) => set({ activeModel }),
      mergeRepos: (repos, owner) =>
        set((state) => {
          const by = new Map(state.projects.map((item) => [item.fullName.toLowerCase(), item]));
          const next: Project[] = [];
          for (const repo of repos) {
            const key = repo.fullName.toLowerCase();
            next.push(mergeOne(by.get(key), repo));
            by.delete(key);
          }
          for (const leftover of by.values()) {
            const sameOwner = leftover.fullName.toLowerCase().startsWith(`${owner.toLowerCase()}/`);
            if (!sameOwner || leftover.visibility === "private") next.push(leftover);
          }
          next.sort((a, b) => Date.parse(b.pushedAt) - Date.parse(a.pushedAt));
          return { projects: next, owner, lastSync: new Date().toISOString() };
        }),
      addRepo: (repo) =>
        set((state) => {
          const exists = state.projects.some(
            (item) => item.fullName.toLowerCase() === repo.fullName.toLowerCase(),
          );
          const projects = exists
            ? state.projects.map((item) =>
                item.fullName.toLowerCase() === repo.fullName.toLowerCase()
                  ? mergeOne(item, repo)
                  : item,
              )
            : [toProject(repo), ...state.projects];
          return { projects };
        }),
      patchProject: (slug, patch) =>
        set((state) => ({
          projects: state.projects.map((item) => (item.slug === slug ? { ...item, ...patch } : item)),
        })),
      setStatus: (slug, status) =>
        set((state) => ({
          projects: state.projects.map((item) => (item.slug === slug ? { ...item, status } : item)),
        })),
      addTodo: (slug, text) =>
        set((state) => ({
          projects: state.projects.map((item) =>
            item.slug === slug
              ? {
                  ...item,
                  todos: [
                    ...item.todos,
                    { id: `${Date.now()}`, text, done: false },
                  ],
                }
              : item,
          ),
        })),
      toggleTodo: (slug, id) =>
        set((state) => ({
          projects: state.projects.map((item) =>
            item.slug === slug
              ? {
                  ...item,
                  todos: item.todos.map((todo) =>
                    todo.id === id ? { ...todo, done: !todo.done } : todo,
                  ),
                }
              : item,
          ),
        })),
      removeTodo: (slug, id) =>
        set((state) => ({
          projects: state.projects.map((item) =>
            item.slug === slug
              ? { ...item, todos: item.todos.filter((todo) => todo.id !== id) }
              : item,
          ),
        })),
      addSuggestedTodos: (slug, texts) =>
        set((state) => ({
          projects: state.projects.map((item) => {
            if (item.slug !== slug) return item;
            const have = new Set(item.todos.map((todo) => todo.text.trim().toLowerCase()));
            const extra = texts
              .map((text) => text.trim())
              .filter((text) => text && !have.has(text.toLowerCase()))
              .map((text, index) => ({ id: `${Date.now()}-${index}`, text, done: false }));
            return { ...item, todos: [...item.todos, ...extra] };
          }),
        })),
      setAudit: (slug, audit, signals) =>
        set((state) => ({
          projects: state.projects.map((item) =>
            item.slug === slug ? { ...item, audit, signals: signals ?? item.signals, memories: [...(item.memories ?? []), { id: `audit-${audit.at}`, category: "progress" as MemoryCategory, title: "Repository audit", content: audit.summary, at: audit.at }].slice(-500) } : item,
          ),
        })),
      setSignals: (slug, signals) =>
        set((state) => ({
          projects: state.projects.map((item) => (item.slug === slug ? { ...item, signals } : item)),
        })),
      setShip: (slug, step, done) =>
        set((state) => ({
          projects: state.projects.map((item) =>
            item.slug === slug ? { ...item, ship: { ...item.ship, [step]: done } } : item,
          ),
        })),
      pushChat: (slug, message) =>
        set((state) => ({
          projects: state.projects.map((item) =>
            item.slug === slug ? { ...item, chat: [...item.chat, message].slice(-40) } : item,
          ),
        })),
      clearChat: (slug) =>
        set((state) => ({
          projects: state.projects.map((item) => (item.slug === slug ? { ...item, chat: [] } : item)),
        })),
      addMemory: (slug, memory) => set((state) => ({ projects: state.projects.map((p) => p.slug !== slug ? p : { ...p, memories: [...(p.memories ?? []), { ...memory, id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, at: new Date().toISOString() }].slice(-500) }) })),
      removeMemory: (slug, id) => set((state) => ({ projects: state.projects.map((p) => p.slug !== slug ? p : { ...p, memories: (p.memories ?? []).filter((m) => m.id !== id) }) })),
      setFlag: (slug, key, value) =>
        set((state) => ({
          projects: state.projects.map((item) =>
            item.slug === slug ? { ...item, flags: { ...item.flags, [key]: value } } : item,
          ),
        })),
      addCustomProvider: (provider) =>
        set((state) => ({ customProviders: [...state.customProviders, provider] })),
      removeCustomProvider: (id) =>
        set((state) => ({
          customProviders: state.customProviders.filter((item) => item.id !== id),
        })),
    }),
    {
      name: "myhub-pro",
      skipHydration: true,
      storage: createJSONStorage(() =>
        typeof window === "undefined"
          ? {
              getItem: () => null,
              setItem: () => undefined,
              removeItem: () => undefined,
            }
          : window.localStorage,
      ),
      partialize: (state) => ({
        owner: state.owner,
        lastSync: state.lastSync,
        projects: state.projects,
        customProviders: state.customProviders,
        activeProvider: state.activeProvider,
        activeModel: state.activeModel,
      }),
    },
  ),
);
