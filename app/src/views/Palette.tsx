import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  BookOpen,
  Calendar,
  Compass,
  FileText,
  LayoutGrid,
  Plus,
  Search,
  SunMoon,
  UserPlus,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { useGraphStore } from "../store";
import { SECTIONS } from "../shell/navigation";

type Icon = React.ComponentType<{
  size: number;
  className?: string;
  "aria-hidden"?: boolean | "true" | "false";
}>;
type Item = {
  id: string;
  group: "Commands" | "Places" | "Stories" | "In your current story";
  label: string;
  sub: string;
  href?: string;
  type?: string;
  icon?: Icon;
  execute?: () => void;
};

const SECTION_META = {
  stories: ["library stories", "Your story library"],
  boneyard: ["ideas capture", "Capture and develop ideas"],
  research: ["references sources telugu scripts", "Explore your sources and references"],
} as const;

function Highlight({ text, query }: { text: string; query: string }) {
  const terms = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  if (!terms.length) return <>{text}</>;
  const regex = new RegExp(
    `(${terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`,
    "gi",
  );
  return (
    <>
      {text
        .split(regex)
        .map((part, i) =>
          terms.some((t) => t === part.toLowerCase()) ? (
            <mark key={i}>{part}</mark>
          ) : (
            <span key={i}>{part}</span>
          ),
        )}
    </>
  );
}

export default function Palette({
  open,
  onClose,
  onJump,
  onNavigate,
  onToggleTheme,
  onOpenDiagnostics,
  onSelectLens,
  onAddScene,
  onAddCharacter,
}: {
  open: boolean;
  onClose: () => void;
  onJump: (id: string, type: string) => void;
  onNavigate: (href: string) => void;
  onToggleTheme?: () => void;
  onOpenDiagnostics?: () => void;
  onSelectLens?: (lens: "map" | "timeline" | "characters" | "script") => void;
  onAddScene?: () => void;
  onAddCharacter?: () => void;
}) {
  const nodes = useGraphStore((s) => s.nodes);
  const projects = useGraphStore((s) => s.projects);
  const projectId = useGraphStore((s) => s.projectId);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const id = useId();
  const q = query.trim().toLowerCase();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;
    const prev = document.activeElement;
    dialog.showModal();
    inputRef.current?.focus();
    return () => {
      dialog.close();
      if (prev instanceof HTMLElement && prev.isConnected) prev.focus();
    };
  }, [open]);

  const items = useMemo<Item[]>(() => {
    const terms = q
      .split(/\s+/)
      .filter(Boolean)
      .map((t) => t.normalize("NFD"));
    const matches = (haystack: string) => {
      if (!terms.length) return true;
      const norm = haystack.toLowerCase().normalize("NFD");
      return terms.every((t) => norm.includes(t));
    };
    const cmd = (
      cid: string,
      label: string,
      sub: string,
      icon: Icon,
      execute: () => void,
    ): Item => ({
      id: cid,
      group: "Commands",
      label,
      sub,
      icon,
      execute,
    });
    const commands: Item[] = [
      ...(onOpenDiagnostics && projectId
        ? [
            cmd(
              "cmd-diagnostics",
              "Story diagnostics",
              "Find disconnected beats, cycles, and gaps in your story",
              Activity,
              onOpenDiagnostics,
            ),
          ]
        : []),
      ...(onToggleTheme
        ? [
            cmd(
              "cmd-theme",
              "Toggle theme",
              "Switch between dark and light workspace themes",
              SunMoon,
              onToggleTheme,
            ),
          ]
        : []),
      ...(onSelectLens && projectId
        ? [
            cmd(
              "cmd-lens-map",
              "Story map",
              "Open the story canvas and its relationship graph",
              LayoutGrid,
              () => onSelectLens("map"),
            ),
            cmd(
              "cmd-lens-timeline",
              "Timeline",
              "Open the sequence board to arrange scenes, sequences, and episodes",
              Calendar,
              () => onSelectLens("timeline"),
            ),
            cmd(
              "cmd-lens-characters",
              "Characters",
              "Open the cast roster, arcs, and character dossiers",
              Users,
              () => onSelectLens("characters"),
            ),
            cmd(
              "cmd-lens-script",
              "Script editor",
              "Write in Fountain and preview the formatted screenplay",
              FileText,
              () => onSelectLens("script"),
            ),
          ]
        : []),
      ...(onAddScene && projectId
        ? [
            cmd(
              "cmd-add-scene",
              "Add scene",
              "Create a new scene card in the current story",
              Plus,
              onAddScene,
            ),
          ]
        : []),
      ...(onAddCharacter && projectId
        ? [
            cmd(
              "cmd-add-character",
              "Add character",
              "Create a new character in the story's cast roster",
              UserPlus,
              onAddCharacter,
            ),
          ]
        : []),
    ].filter((c) => matches(`${c.label} ${c.sub} ${c.id}`));

    const places: Item[] = SECTIONS.filter((s) =>
      matches(`${s.label} ${SECTION_META[s.id][0]}`),
    ).map((s) => ({
      id: s.id,
      group: "Places",
      label: s.label,
      sub: SECTION_META[s.id][1],
      href: s.href,
    }));
    if (q && matches("account profile settings save sync")) {
      places.push({
        id: "account",
        group: "Places",
        label: "Account",
        sub: "Manage your profile and cloud sync",
        href: "/profile",
        icon: UserRound,
      });
    }

    const stories: Item[] = projects
      .filter((s) => matches(`${s.title} ${s.synopsis ?? ""} ${s.author ?? ""}`))
      .sort(
        (a, b) =>
          Number(b.id === projectId) - Number(a.id === projectId) || a.title.localeCompare(b.title),
      )
      .slice(0, 8)
      .map((s) => ({
        id: s.id,
        group: "Stories",
        label: s.title,
        sub: s.id === projectId ? "Current story" : "Open story",
        href: `/stories/${encodeURIComponent(s.id)}`,
      }));

    const storyNodes: Item[] = Object.values(nodes)
      .filter(
        (n) =>
          n.type !== "project" &&
          n.type !== "reference" &&
          matches(
            `${n.title} ${n.synopsis ?? ""} ${n.type} ${n.fountain ?? ""} ${n.backstory ?? ""} ${n.role ?? ""} ${n.age ?? ""} ${n.traits ?? ""} ${n.motivation ?? ""} ${n.conflict ?? ""} ${n.appearance ?? ""} ${n.relationships ?? ""}`,
          ),
      )
      .sort(
        (a, b) =>
          Number(b.title.toLowerCase().startsWith(q)) -
            Number(a.title.toLowerCase().startsWith(q)) || a.title.localeCompare(b.title),
      )
      .slice(0, 12)
      .map((n) => ({
        id: n.id,
        group: "In your current story",
        label: n.title || "Untitled",
        sub: n.type + (n.synopsis ? ` · ${n.synopsis}` : ""),
        type: n.type,
      }));

    if (!q) {
      const shortcuts = projectId ? commands.filter((item) => item.id.startsWith("cmd-lens-")) : [];
      return [...shortcuts, ...places, ...stories.slice(0, 5), ...storyNodes.slice(0, 5)];
    }
    const score = (item: Item) =>
      item.label.toLowerCase() === q ? 2 : Number(item.label.toLowerCase().startsWith(q));
    return [places, stories, storyNodes, commands]
      .map((group) => group.sort((a, b) => score(b) - score(a)))
      .sort((a, b) => (b[0] ? score(b[0]) : 0) - (a[0] ? score(a[0]) : 0))
      .flat();
  }, [
    q,
    nodes,
    projects,
    projectId,
    onOpenDiagnostics,
    onToggleTheme,
    onSelectLens,
    onAddScene,
    onAddCharacter,
  ]);

  const safeActive = Math.max(0, Math.min(active, items.length - 1));
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [safeActive, items]);

  function choose(item: Item | undefined) {
    if (!item) return;
    onClose();
    if (item.execute) item.execute();
    else if (item.href) onNavigate(item.href);
    else onJump(item.id, item.type ?? "scene");
  }

  return (
    <dialog
      ref={dialogRef}
      className="tln-palette"
      aria-label="Quick search and commands"
      aria-describedby={`${id}-scope`}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={(e) => {
        if (!((e.ctrlKey || e.metaKey) && ["k", "s"].includes(e.key.toLowerCase())))
          e.stopPropagation();
        if (e.key !== "Tab") return;
        const controls = e.currentTarget.querySelectorAll<HTMLElement>("input, button");
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }}
      onClick={(e) => {
        if (e.target !== e.currentTarget) return;
        const r = e.currentTarget.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
          onClose();
      }}
    >
      <div className="tln-palette__search-row">
        <Search size={20} aria-hidden="true" />
        <input
          ref={inputRef}
          className="tln-palette__input"
          role="combobox"
          aria-label="Search stories, commands, and current story content"
          aria-expanded="true"
          aria-autocomplete="list"
          aria-controls={`${id}-results`}
          aria-activedescendant={items.length ? `${id}-item-${safeActive}` : undefined}
          placeholder="Search or run a command…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setActive(
                items.length
                  ? (safeActive + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length
                  : 0,
              );
            } else if (e.key === "Enter") {
              e.preventDefault();
              choose(items[safeActive]);
            }
          }}
        />
        <button className="tln-palette__close" aria-label="Close quick search" onClick={onClose}>
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      <p className="sr-only" id={`${id}-scope`}>
        Search your stories, current story content, or workspace commands.
      </p>
      <div
        className="tln-palette__list"
        ref={listRef}
        id={`${id}-results`}
        role="listbox"
        aria-label="Search results"
      >
        {items.map((item, index) => {
          const RowIcon =
            item.icon ??
            (item.group === "Places" ? Compass : item.group === "Stories" ? BookOpen : Search);
          return (
            <div key={`${item.group}-${item.id}`} role="presentation">
              {items[index - 1]?.group !== item.group && (
                <div className="tln-palette__group" role="presentation">
                  {item.group}
                </div>
              )}
              <div
                id={`${id}-item-${index}`}
                role="option"
                aria-selected={index === safeActive}
                className={`tln-palette__item${index === safeActive ? " tln-palette__item--on" : ""}`}
                onMouseMove={() => setActive(index)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(item)}
              >
                <span className="tln-palette__icon" aria-hidden="true">
                  <RowIcon size={17} />
                </span>
                <span className="tln-palette__copy">
                  <span className="tln-palette__label">
                    <Highlight text={item.label} query={q} />
                  </span>
                  <span className="tln-palette__sub">{item.sub}</span>
                </span>
                <ArrowUpRight size={15} className="tln-palette__arrow" aria-hidden="true" />
              </div>
            </div>
          );
        })}
      </div>
      {!items.length && (
        <div className="tln-palette__empty">
          <Search size={25} aria-hidden="true" />
          <strong>No matches for “{query.trim()}”</strong>
          <p>Try a story title, command (diagnostics, theme, add), or character name.</p>
          <button
            className="tln-btn"
            onClick={() => {
              setQuery("");
              setActive(0);
              inputRef.current?.focus();
            }}
          >
            Clear search
          </button>
        </div>
      )}
      <div className="tln-palette__hint">
        <span className="tln-palette__keys">
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> Select
          </span>
          <span>
            <kbd>↵</kbd> Open
          </span>
          <span>
            <kbd>Esc</kbd> Close
          </span>
        </span>
        <span role="status">
          {items.length} {items.length === 1 ? "result" : "results"}
        </span>
      </div>
    </dialog>
  );
}
