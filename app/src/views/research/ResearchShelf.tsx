import { Fragment, useState, type KeyboardEvent, type ReactNode } from "react";
import { ChevronDown, Clapperboard, Globe } from "lucide-react";
import {
  SHELF_BOOKS,
  SERIES_SPOTLIGHT,
  TELUGU_SCRIPTS,
  shelfCategoryLabel,
  shelfCategoryOf,
  type SeriesSpotlight,
  type ShelfBook,
  type ShelfKind,
  type TeluguScript,
} from "../../data/teluguScripts";

type ShelfItem = TeluguScript | SeriesSpotlight | ShelfBook;
export const SHELF_ITEMS: ShelfItem[] = [...TELUGU_SCRIPTS, ...SERIES_SPOTLIGHT, ...SHELF_BOOKS];
const countOf = (fn: (t: ShelfItem) => boolean) => SHELF_ITEMS.filter(fn).length;
const KIND_OPTS = (
  [
    ["movie", "Movies"],
    ["series", "Web series"],
    ["book", "Books"],
  ] as const
).map(([key, label]) => [key, label, countOf((t) => shelfCategoryOf(t).kind === key)] as const);
const LANG_OPTS = [...new Set(SHELF_ITEMS.map((t) => shelfCategoryOf(t).lang))].map(
  (l) => [l, l, countOf((t) => shelfCategoryOf(t).lang === l)] as const,
);

export const ShelfHead = (p: { hint: string; extra?: string; children: ReactNode }) => (
  <div className={`rs-blueprints__head${p.extra ?? ""}`}>
    <span className="tln-sheets__label rs-blueprints__label">{p.children}</span>
    <span className="rs-blueprints__hint">{p.hint}</span>
  </div>
);

export const ExtLink = (p: {
  href: string;
  className?: string;
  stop?: boolean;
  children: ReactNode;
}) => (
  <a
    className={p.className ?? "tln-btn"}
    href={p.href}
    target="_blank"
    rel="noreferrer noopener"
    onClick={p.stop ? (e) => e.stopPropagation() : undefined}
  >
    {p.children}
  </a>
);

export const ScopeSelect = (p: {
  id?: string;
  title: string;
  ariaLabel: string;
  icon: ReactNode;
  value: string;
  onChange: (v: string) => void;
  children: ReactNode;
}) => (
  <div className="rs-scope-filter" title={p.title}>
    {p.icon}
    <select
      id={p.id}
      className="rs-scope-filter__select"
      aria-label={p.ariaLabel}
      value={p.value}
      onChange={(e) => p.onChange(e.target.value)}
    >
      {p.children}
    </select>
    <ChevronDown size={14} className="rs-scope-filter__arrow" aria-hidden="true" />
  </div>
);

function ShelfTicket({
  item,
  flipped,
  onFlip,
  onSave,
  scopeTitle,
}: {
  item: ShelfItem;
  flipped: boolean;
  onFlip: () => void;
  onSave: () => void;
  scopeTitle: string;
}) {
  const isBook = "author" in item;
  const cat = isBook ? `${item.lang} · Books` : shelfCategoryLabel(item);
  const by = isBook ? item.author : item.writer;
  const tag = isBook ? item.detail : item.format;
  const pdf = !isBook && item.pdfUrl && item.pdfUrl !== item.pageUrl ? item.pdfUrl : null;
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      onFlip();
    }
  };
  return (
    <div
      role="button"
      tabIndex={0}
      aria-expanded={flipped}
      aria-label={`${item.title}${isBook ? "" : ` (${item.year})`} — flip for details`}
      title={isBook ? `${item.title} — ${by}` : `${item.title} (${item.year}) — ${tag}`}
      className={`tln-btn rs-blueprint-card rs-ticket${flipped ? " rs-ticket--flip" : ""}`}
      onClick={onFlip}
      onKeyDown={onKeyDown}
    >
      <div className="rs-ticket__face rs-ticket__front" aria-hidden={flipped}>
        <span className="rs-ticket__poster" aria-hidden="true">
          {item.title.charAt(0)}
          {item.posterUrl && (
            <img
              src={item.posterUrl}
              alt=""
              loading="lazy"
              onError={(e) => e.currentTarget.remove()}
            />
          )}
        </span>
        <span className="rs-ticket__main">
          <span className="rs-ticket__title">
            {item.title} <span>· {item.year}</span>
          </span>
          <span className="rs-ticket__by">{by}</span>
          <span className="rs-ticket__chips">
            <span className="rs-chip">{cat}</span>
            <span className="rs-chip">{tag}</span>
          </span>
        </span>
        <span className="rs-ticket__stub" aria-hidden="true">
          <small>{isBook ? "READ" : "episodes" in item ? "EPs" : "READ"}</small>
          <b>{isBook ? "BOOK" : "episodes" in item ? item.episodes : item.year}</b>
        </span>
      </div>
      <div className="rs-ticket__face rs-ticket__back" aria-hidden={!flipped}>
        <p className="rs-ticket__kicker">
          {cat} · {item.source}
        </p>
        <p className="rs-ticket__meta">
          {isBook ? `${by} · ${item.year} · ${tag}` : `Directed by ${item.director}`}
        </p>
        <p className="rs-ticket__log">{isBook ? item.blurb : item.logline}</p>
        <p className="rs-ticket__why">
          <b>{isBook ? "Why read it:" : "Why study it:"}</b> {isBook ? item.why : item.studyNote}
        </p>
        <div className="rs-ticket__actions">
          <ExtLink href={item.pageUrl} className="tln-btn tln-btn--accent" stop>
            {isBook ? "Open book page ↗" : "Open script ↗"}
          </ExtLink>
          {pdf && (
            <ExtLink href={pdf} stop>
              PDF
            </ExtLink>
          )}
          <button
            className="tln-btn"
            title={`Save as note to ${scopeTitle}`}
            onClick={(e) => {
              e.stopPropagation();
              onSave();
            }}
          >
            + Save
          </button>
        </div>
      </div>
    </div>
  );
}

export function ResearchShelf({
  scopeTitle,
  onSave,
}: {
  scopeTitle: string;
  onSave: (title: string, extra: { synopsis: string; url: string }, onDone: () => void) => void;
}) {
  const [query, setQuery] = useState("");
  const [what, setWhat] = useState<"all" | ShelfKind>("all");
  const [lang, setLang] = useState("all");
  const [flipped, setFlipped] = useState<Record<"script" | "book", string | null>>({
    script: null,
    book: null,
  });
  const words = query.toLowerCase().trim().split(/\s+/);
  const matches = (t: ShelfItem) => {
    const c = shelfCategoryOf(t);
    const f =
      "author" in t
        ? [t.author, t.blurb, t.why]
        : [t.writer, t.director, t.genre, t.logline, t.studyNote];
    const idx = [t.title, t.year, c.lang, ...f].join(" ").toLowerCase();
    return (
      words.every((w) => idx.includes(w)) &&
      (what === "all" || c.kind === what) &&
      (lang === "all" || c.lang === lang)
    );
  };
  const sections = [
    [
      "Movies",
      "Shooting scripts & transcripts, shared by makers — free to read.",
      TELUGU_SCRIPTS.filter(matches) as ShelfItem[],
      "script" as const,
    ],
    [
      "Web series",
      "No Telugu series scripts are shared publicly yet — this Hindi landmark teaches serial structure instead.",
      SERIES_SPOTLIGHT.filter(matches) as ShelfItem[],
      "script" as const,
    ],
    [
      "Books",
      "Craft books to own or borrow — publishers and bookshops, never piracy.",
      SHELF_BOOKS.filter(matches) as ShelfItem[],
      "book" as const,
    ],
  ] as const;
  const visible = sections.reduce((sum, [, , items]) => sum + items.length, 0);
  const saveItem = (item: ShelfItem, slot: "script" | "book") => {
    const isBook = "author" in item;
    const title = isBook ? `${item.title} — book` : `${item.title} (${item.year}) — screenplay`;
    const synopsis = isBook
      ? `${item.title} (${item.year}) — ${item.lang} · Books.\nBy ${item.author}. ${item.detail}.\n\n${item.blurb}\n\nWhy read it: ${item.why}`
      : `${item.title} (${item.year}) — ${shelfCategoryLabel(item)}.\nWritten by ${item.writer}; directed by ${item.director}.\nFormat: ${item.format}. Source: ${item.source}.\n\n${item.logline}\n\nWhy study it: ${item.studyNote}`;
    onSave(title, { synopsis, url: item.pageUrl }, () =>
      setFlipped((f) => ({ ...f, [slot]: null })),
    );
  };
  const filters = [
    [
      "rs-telugu-what",
      "What",
      "Show one kind of shelf item",
      "What kind",
      Clapperboard,
      what,
      (v: string) => setWhat(v as "all" | ShelfKind),
      `Everything (${SHELF_ITEMS.length})`,
      KIND_OPTS,
    ],
    [
      "rs-telugu-lang",
      "Language",
      "Show one language",
      "Language",
      Globe,
      lang,
      setLang,
      `All languages (${SHELF_ITEMS.length})`,
      LANG_OPTS,
    ],
  ] as const;

  return (
    <div className="tln-sheets rs-guides rs-telugu">
      <ShelfHead hint="Search by title, creator, year, or subject.">
        <Clapperboard size={14} aria-hidden="true" /> Screenplay study shelf
      </ShelfHead>
      <div className="rs-telugu__filtersbar">
        <input
          className="shelf-search"
          type="search"
          aria-label="Search study shelf"
          placeholder="Search the shelf…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {filters.map(([id, label, title, ariaLabel, Icon, value, onChange, allLabel, opts]) => (
          <div key={id} className="rs-telugu__filter">
            <label htmlFor={id}>{label}</label>
            <ScopeSelect
              id={id}
              title={title}
              ariaLabel={ariaLabel}
              icon={<Icon size={15} className="rs-scope-filter__icon" aria-hidden="true" />}
              value={value}
              onChange={onChange}
            >
              <option value="all">{allLabel}</option>
              {opts.map(([key, name, count]) => (
                <option key={key} value={key}>
                  {name} ({count})
                </option>
              ))}
            </ScopeSelect>
          </div>
        ))}
        <span className="rs-telugu__count" aria-live="polite">
          Showing <strong>{visible}</strong> of {SHELF_ITEMS.length}
        </span>
      </div>
      {sections.map(
        ([label, hint, items, slot]) =>
          items.length > 0 && (
            <Fragment key={label}>
              <ShelfHead hint={hint} extra=" rs-telugu__sechead">
                {label}
              </ShelfHead>
              <div className="rs-blueprints__cards">
                {items.map((item) => (
                  <ShelfTicket
                    key={item.id}
                    item={item}
                    flipped={flipped[slot] === item.id}
                    onFlip={() =>
                      setFlipped((f) => ({ ...f, [slot]: f[slot] === item.id ? null : item.id }))
                    }
                    onSave={() => saveItem(item, slot)}
                    scopeTitle={scopeTitle}
                  />
                ))}
              </div>
            </Fragment>
          ),
      )}
      {visible === 0 && (
        <div className="rs-empty">
          <h2>Nothing on this shelf combination</h2>
          <p>Try another search or clear the filters.</p>
          <button
            className="tln-btn"
            onClick={() => {
              setQuery("");
              setWhat("all");
              setLang("all");
            }}
          >
            Reset filters
          </button>
        </div>
      )}
    </div>
  );
}
