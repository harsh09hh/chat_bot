import {
  Check,
  ChevronLeft,
  ChevronRight,
  Folder,
  FolderInput,
  FolderMinus,
  FolderOpen,
  FolderPlus,
  LogOut,
  MoreHorizontal,
  PanelLeftClose,
  Pencil,
  Pin,
  PinOff,
  Search,
  Trash2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ConversationSummary, Limits } from "../lib/chat";
import type { ConversationPatch } from "../lib/conversations";
import type { Project } from "../lib/projects";
import { useAuth } from "../lib/authContext";
import { cn } from "../lib/utils";
import { InlineEdit, Menu, MenuItem, MenuSeparator } from "./ui/menu";

/** Matches the server's caps. */
const MAX_TITLE_CHARS = 100;
const MAX_PROJECT_NAME_CHARS = 60;

type Props = {
  conversations: ConversationSummary[];
  status: "loading" | "ready" | "error";
  limits: Limits;
  activeId: string | null;
  /** Shown under the New Chat button, e.g. when the chat limit is reached. */
  notice: string | null;
  projects: Project[];
  maxProjects: number;
  /** Bumped by the collapsed rail's search button to focus the search field. */
  searchFocusKey: number;
  onNewChat: () => void;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onUpdateChat: (id: string, patch: ConversationPatch) => void;
  /** Resolves to the new project, or null if it could not be created. */
  onCreateProject: (name: string) => Promise<Project | null>;
  onRenameProject: (id: string, name: string) => void;
  onDeleteProject: (id: string) => void;
  onCollapse: () => void;
  onRetry: () => void;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** Bucket a chat by how recently it was active, like ChatGPT's sidebar. */
function groupLabel(updatedAt: string, now: Date): string {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const t = new Date(updatedAt).getTime();
  if (t >= startOfToday) return "Today";
  if (t >= startOfToday - DAY_MS) return "Yesterday";
  if (t >= startOfToday - 7 * DAY_MS) return "Previous 7 Days";
  return "Older";
}

const GROUP_ORDER = ["Today", "Yesterday", "Previous 7 Days", "Older"];

const SectionLabel = ({ children }: { children: string }) => (
  <div className="px-2 py-1 text-xs font-semibold text-primary dark:text-pink-300/80">{children}</div>
);

const Sidebarbox = ({
  conversations,
  status,
  limits,
  activeId,
  notice,
  projects,
  maxProjects,
  searchFocusKey,
  onNewChat,
  onSelect,
  onDelete,
  onUpdateChat,
  onCreateProject,
  onRenameProject,
  onDeleteProject,
  onCollapse,
  onRetry,
}: Props) => {
  const { user, logout } = useAuth();
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [addingProject, setAddingProject] = useState(false);
  const [renamingProject, setRenamingProject] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const query = search.trim().toLowerCase();

  useEffect(() => {
    if (searchFocusKey > 0) searchRef.current?.focus();
  }, [searchFocusKey]);

  const matches = (c: ConversationSummary) => !query || c.title.toLowerCase().includes(query);
  const projectIds = new Set(projects.map((p) => p.id));
  // A chat whose project no longer exists (deleted elsewhere) falls back to the main list.
  const inProject = (c: ConversationSummary) => c.projectId !== null && projectIds.has(c.projectId);

  const pinned = conversations.filter((c) => c.pinned && matches(c));

  const now = new Date();
  const byGroup = new Map<string, ConversationSummary[]>();
  for (const c of conversations) {
    if (c.pinned || inProject(c) || !matches(c)) continue;
    const label = groupLabel(c.updatedAt, now);
    byGroup.set(label, [...(byGroup.get(label) ?? []), c]);
  }
  const groups = GROUP_ORDER.filter((l) => byGroup.has(l)).map((label) => ({ label, items: byGroup.get(label)! }));

  const projectRows = projects
    .map((p) => {
      const chats = conversations
        .filter((c) => c.projectId === p.id)
        .sort((a, b) => Number(b.pinned) - Number(a.pinned));
      const nameHit = p.name.toLowerCase().includes(query);
      const shown = query && !nameHit ? chats.filter(matches) : chats;
      return { project: p, chats: shown, visible: !query || nameHit || shown.length > 0 };
    })
    .filter((r) => r.visible);

  const toggleProject = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const confirmDelete = (c: ConversationSummary) => {
    if (window.confirm(`Delete "${c.title}"? This can't be undone.`)) onDelete(c.id);
  };

  const confirmDeleteProject = (p: Project) => {
    if (window.confirm(`Delete project "${p.name}"? Its chats are kept and move back to your chat list.`)) {
      onDeleteProject(p.id);
    }
  };

  const moveToProject = (chatId: string, projectId: string | null) => {
    onUpdateChat(chatId, { projectId });
    if (projectId) setExpanded((prev) => new Set(prev).add(projectId));
  };

  const createProjectAndMove = async (chatId: string, name: string) => {
    const project = await onCreateProject(name);
    if (project) moveToProject(chatId, project.id);
  };

  const canAddProject = projects.length < maxProjects;

  const chatRow = (c: ConversationSummary, nested = false) => (
    <ChatRow
      key={c.id}
      chat={c}
      active={c.id === activeId}
      nested={nested}
      projects={projects}
      canAddProject={canAddProject}
      onSelect={() => onSelect(c.id)}
      onRename={(title) => onUpdateChat(c.id, { title })}
      onTogglePin={() => onUpdateChat(c.id, { pinned: !c.pinned })}
      onMove={(projectId) => moveToProject(c.id, projectId)}
      onCreateProjectAndMove={(name) => void createProjectAndMove(c.id, name)}
      onDelete={() => confirmDelete(c)}
    />
  );

  const nothingFound = query && pinned.length === 0 && groups.length === 0 && projectRows.length === 0;

  return (
    <div className="flex h-full flex-col bg-gradient-to-b from-gradient-noise-top to-background p-2 text-sidebar-foreground">
      <div className="relative flex h-8 items-center justify-center">
        <button
          type="button"
          aria-label="Close sidebar"
          title="Close sidebar"
          onClick={onCollapse}
          className="absolute left-0 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
        >
          <PanelLeftClose className="size-4" aria-hidden="true" />
        </button>
        <span className="flex items-center gap-2 select-none">
          <img src="/kyro-logo.png" alt="" className="size-6 rounded-md" draggable={false} />
          <span className="text-lg font-bold tracking-tight text-wordmark">Kyro</span>
        </span>
      </div>

      <button
        type="button"
        onClick={onNewChat}
        className="border-reflect mt-2 flex h-9 w-full items-center justify-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 dark:bg-primary/20 dark:text-pink-200 dark:hover:bg-primary/30"
      >
        New Chat
      </button>
      {notice && (
        <p role="alert" className="mt-2 rounded-md border border-destructive/40 bg-destructive/15 px-3 py-2 text-xs text-foreground">
          {notice}
        </p>
      )}

      <div className="mt-3 flex items-center gap-2 border-b border-chat-border px-3">
        <Search className="size-4 shrink-0 text-muted-foreground/70" aria-hidden="true" />
        <input
          ref={searchRef}
          type="text"
          placeholder="Search your threads..."
          aria-label="Search your threads"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full bg-transparent py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground/50"
        />
      </div>

      <div className="mt-2 flex-1 overflow-y-auto">
        {/* Projects */}
        {(!query || projectRows.length > 0) && (
          <div className="mb-3">
            <SectionLabel>Projects</SectionLabel>
            {!query &&
              (addingProject ? (
                <div className="px-1 py-1">
                  <InlineEdit
                    initial=""
                    placeholder="Project name"
                    maxLength={MAX_PROJECT_NAME_CHARS}
                    onSave={(name) => {
                      setAddingProject(false);
                      void onCreateProject(name).then((p) => {
                        if (p) setExpanded((prev) => new Set(prev).add(p.id));
                      });
                    }}
                    onCancel={() => setAddingProject(false)}
                  />
                </div>
              ) : (
                <button
                  type="button"
                  disabled={!canAddProject}
                  title={canAddProject ? "Create a project" : `You can have up to ${maxProjects} projects`}
                  onClick={() => setAddingProject(true)}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm text-sidebar-foreground/90 transition-colors hover:bg-sidebar-accent disabled:pointer-events-none disabled:opacity-50"
                >
                  <FolderPlus className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  New project
                </button>
              ))}

            {projectRows.map(({ project: p, chats }) => {
              const open = Boolean(query) || expanded.has(p.id);
              return (
                <div key={p.id}>
                  {renamingProject === p.id ? (
                    <div className="px-1 py-1">
                      <InlineEdit
                        initial={p.name}
                        maxLength={MAX_PROJECT_NAME_CHARS}
                        onSave={(name) => {
                          setRenamingProject(null);
                          onRenameProject(p.id, name);
                        }}
                        onCancel={() => setRenamingProject(null)}
                      />
                    </div>
                  ) : (
                    <ProjectRow
                      project={p}
                      open={open}
                      count={chats.length}
                      onToggle={() => toggleProject(p.id)}
                      onRename={() => setRenamingProject(p.id)}
                      onDelete={() => confirmDeleteProject(p)}
                    />
                  )}
                  {open && (
                    <div className="ml-3 border-l border-chat-border pl-1.5">
                      {chats.length > 0 ? (
                        chats.map((c) => chatRow(c, true))
                      ) : (
                        <p className="px-2 py-1.5 text-xs text-muted-foreground/60">
                          No chats yet. Use a chat's ⋯ menu to add it here.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Pinned */}
        {pinned.length > 0 && (
          <div className="mb-3">
            <SectionLabel>Pinned</SectionLabel>
            {pinned.map((c) => chatRow(c))}
          </div>
        )}

        {/* Chats by recency */}
        {groups.map((g) => (
          <div key={g.label} className="mb-3">
            <SectionLabel>{g.label}</SectionLabel>
            {g.items.map((c) => chatRow(c))}
          </div>
        ))}

        {status === "loading" && <p className="px-2 py-4 text-center text-xs text-muted-foreground/60">Loading chats…</p>}
        {status === "error" && (
          <p className="px-2 py-4 text-center text-xs text-muted-foreground/80">
            Couldn't load your chats.{" "}
            <button type="button" onClick={onRetry} className="underline">
              Retry
            </button>
          </p>
        )}
        {status === "ready" && (nothingFound || (!query && conversations.length === 0)) && (
          <p className="px-2 py-4 text-center text-xs text-muted-foreground/60">
            {query ? "No threads found" : "No chats yet. Send a message to start one."}
          </p>
        )}
      </div>

      <div className="px-2 pb-1 text-xs text-muted-foreground/70 tabular-nums">
        {conversations.length} of {limits.maxChats} chats used
      </div>

      <div className="flex items-center gap-2 rounded-lg p-3">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{user?.name}</div>
          <div className="truncate text-xs text-muted-foreground">{user?.email}</div>
        </div>
        <button
          type="button"
          aria-label="Log out"
          title="Log out"
          onClick={() => void logout()}
          className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
        >
          <LogOut className="size-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};

/** The ⋯ button that appears on hover, and stays while its menu is open. */
const dotsButtonClass = (visible: boolean) =>
  cn(
    "mr-1 shrink-0 rounded-md p-1.5 text-muted-foreground transition-opacity hover:text-foreground focus-visible:opacity-100",
    visible ? "opacity-100" : "opacity-0 group-hover:opacity-100",
  );

function ProjectRow({
  project,
  open,
  count,
  onToggle,
  onRename,
  onDelete,
}: {
  project: Project;
  open: boolean;
  count: number;
  onToggle: () => void;
  onRename: () => void;
  onDelete: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const FolderIcon = open ? FolderOpen : Folder;
  return (
    <div className={cn("group flex items-center rounded-lg transition-colors hover:bg-sidebar-accent", menuOpen && "bg-sidebar-accent")}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        title={project.name}
        className="flex min-w-0 flex-1 items-center gap-2 px-2 py-2 text-left text-sm text-sidebar-foreground/90"
      >
        <FolderIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="truncate">{project.name}</span>
        {count > 0 && <span className="shrink-0 text-xs text-muted-foreground/60 tabular-nums">{count}</span>}
      </button>
      <Menu
        open={menuOpen}
        onOpenChange={setMenuOpen}
        align="start"
        trigger={
          <button type="button" aria-label={`Options for project ${project.name}`} className={dotsButtonClass(menuOpen)}>
            <MoreHorizontal className="size-4" aria-hidden="true" />
          </button>
        }
      >
        <MenuItem
          icon={<Pencil />}
          onClick={() => {
            setMenuOpen(false);
            onRename();
          }}
        >
          Rename project
        </MenuItem>
        <MenuSeparator />
        <MenuItem
          icon={<Trash2 />}
          destructive
          onClick={() => {
            setMenuOpen(false);
            onDelete();
          }}
        >
          Delete project
        </MenuItem>
      </Menu>
    </div>
  );
}

function ChatRow({
  chat,
  active,
  nested,
  projects,
  canAddProject,
  onSelect,
  onRename,
  onTogglePin,
  onMove,
  onCreateProjectAndMove,
  onDelete,
}: {
  chat: ConversationSummary;
  active: boolean;
  nested: boolean;
  projects: Project[];
  canAddProject: boolean;
  onSelect: () => void;
  onRename: (title: string) => void;
  onTogglePin: () => void;
  onMove: (projectId: string | null) => void;
  onCreateProjectAndMove: (name: string) => void;
  onDelete: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [view, setView] = useState<"main" | "projects">("main");
  const [naming, setNaming] = useState(false);
  const [renaming, setRenaming] = useState(false);

  const changeMenu = (open: boolean) => {
    setMenuOpen(open);
    if (!open) {
      setView("main");
      setNaming(false);
    }
  };
  /** Close the menu, then act. */
  const pick = (action: () => void) => () => {
    changeMenu(false);
    action();
  };

  if (renaming) {
    return (
      <div className="px-1 py-1">
        <InlineEdit
          initial={chat.title}
          maxLength={MAX_TITLE_CHARS}
          onSave={(title) => {
            setRenaming(false);
            onRename(title);
          }}
          onCancel={() => setRenaming(false)}
        />
      </div>
    );
  }

  return (
    <div
      className={cn(
        "group flex items-center rounded-lg transition-colors hover:bg-sidebar-accent",
        (active || menuOpen) && "bg-sidebar-accent",
      )}
    >
      <button
        type="button"
        onClick={onSelect}
        aria-current={active ? "page" : undefined}
        title={chat.title}
        className={cn(
          "flex min-w-0 flex-1 items-center gap-1.5 py-2 text-left text-sm text-sidebar-foreground/90",
          nested ? "px-1.5" : "px-2",
        )}
      >
        {chat.pinned && <Pin className="size-3 shrink-0 text-muted-foreground" aria-label="Pinned" />}
        <span className="truncate">{chat.title}</span>
      </button>

      <Menu
        open={menuOpen}
        onOpenChange={changeMenu}
        align="start"
        trigger={
          <button type="button" aria-label={`Options for chat: ${chat.title}`} className={dotsButtonClass(menuOpen || active)}>
            <MoreHorizontal className="size-4" aria-hidden="true" />
          </button>
        }
      >
        {view === "main" ? (
          <>
            <MenuItem icon={chat.pinned ? <PinOff /> : <Pin />} onClick={pick(onTogglePin)}>
              {chat.pinned ? "Unpin" : "Pin"}
            </MenuItem>
            <MenuItem icon={<Pencil />} onClick={pick(() => setRenaming(true))}>
              Rename
            </MenuItem>
            <MenuItem
              icon={<FolderInput />}
              trailing={<ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />}
              onClick={() => setView("projects")}
            >
              {chat.projectId ? "Move to project" : "Add to project"}
            </MenuItem>
            <MenuSeparator />
            <MenuItem icon={<Trash2 />} destructive onClick={pick(onDelete)}>
              Delete
            </MenuItem>
          </>
        ) : (
          <>
            <MenuItem
              icon={<ChevronLeft />}
              className="text-muted-foreground"
              onClick={() => {
                setView("main");
                setNaming(false);
              }}
            >
              Back
            </MenuItem>
            <MenuSeparator />
            <div className="max-h-64 overflow-y-auto">
              {projects.length === 0 && !naming && (
                <p className="px-2.5 py-2 text-xs text-muted-foreground/70">No projects yet.</p>
              )}
              {projects.map((p) => (
                <MenuItem
                  key={p.id}
                  icon={<Folder />}
                  trailing={chat.projectId === p.id ? <Check className="size-4" aria-label="Current project" /> : null}
                  onClick={pick(() => {
                    if (chat.projectId !== p.id) onMove(p.id);
                  })}
                >
                  {p.name}
                </MenuItem>
              ))}
            </div>
            {naming ? (
              <div className="p-1">
                <InlineEdit
                  initial=""
                  placeholder="Project name"
                  maxLength={MAX_PROJECT_NAME_CHARS}
                  onSave={(name) => {
                    changeMenu(false);
                    onCreateProjectAndMove(name);
                  }}
                  onCancel={() => setNaming(false)}
                />
              </div>
            ) : (
              <MenuItem icon={<FolderPlus />} disabled={!canAddProject} onClick={() => setNaming(true)}>
                New project
              </MenuItem>
            )}
            {chat.projectId && (
              <>
                <MenuSeparator />
                <MenuItem icon={<FolderMinus />} onClick={pick(() => onMove(null))}>
                  Remove from project
                </MenuItem>
              </>
            )}
          </>
        )}
      </Menu>
    </div>
  );
}

export default Sidebarbox;
