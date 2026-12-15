import { useState } from "react";
import Link from "next/link";
import { Moon, PanelLeftClose, PanelLeftOpen, Search, Sun, UserRound } from "lucide-react";
import Logo from "../views/Logo";
import { SECTIONS } from "./navigation";

export function AppHeader({
  section,
  theme,
  status,
  bootError,
  toggleTheme,
  onOpenPalette,
  onPrefetchSection,
  onPrefetchPalette,
}: {
  section: "stories" | "boneyard" | "research" | "story";
  theme: "dark" | "light";
  status: string;
  bootError: string | null;
  toggleTheme: () => void;
  onOpenPalette: () => void;
  onPrefetchSection?: (id: string) => void;
  onPrefetchPalette?: () => void;
}) {
  const [compact, setCompact] = useState(() => {
    try {
      return localStorage.getItem("throughline:compact-nav") === "true";
    } catch {
      return false;
    }
  });
  const toggleLabel = compact ? "Expand navigation" : "Collapse navigation";

  return (
    <>
      <header className="tln-header" data-compact={compact}>
        <div className="tln-header__top">
          <Link
            href="/stories"
            className="tln-brand"
            title="All stories"
            aria-label="Story Lane, all stories"
          >
            <Logo />
          </Link>
          <button
            type="button"
            className="tln-nav-toggle"
            title={toggleLabel}
            aria-label={toggleLabel}
            aria-expanded={!compact}
            aria-controls="studio-sections"
            onClick={() => {
              setCompact(!compact);
              try {
                localStorage.setItem("throughline:compact-nav", String(!compact));
              } catch {
                // The in-memory preference still works without storage.
              }
            }}
          >
            {compact ? (
              <PanelLeftOpen size={16} aria-hidden="true" />
            ) : (
              <PanelLeftClose size={16} aria-hidden="true" />
            )}
          </button>
        </div>
        <nav id="studio-sections" className="tln-nav" aria-label="Sections">
          {SECTIONS.map((sec) => {
            const current =
              section === sec.id
                ? "page"
                : section === "story" && sec.id === "stories"
                  ? "location"
                  : undefined;
            return (
              <Link
                key={sec.id}
                href={sec.href}
                aria-label={sec.label}
                title={compact ? sec.label : undefined}
                aria-current={current}
                className={`tln-nav__tab${current ? " tln-nav__tab--on" : ""}`}
                onPointerEnter={() => onPrefetchSection?.(sec.id)}
                onFocus={() => onPrefetchSection?.(sec.id)}
              >
                {sec.icon}
                <span className="tln-nav__label">{sec.label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="tln-header__actions">
          <button
            className="tln-quick-search"
            onClick={onOpenPalette}
            onPointerEnter={onPrefetchPalette}
            onFocus={onPrefetchPalette}
            aria-label="Quick search"
            aria-haspopup="dialog"
            aria-keyshortcuts="Control+k Meta+k"
            title="Quick search (Ctrl+K / ⌘K)"
          >
            <Search size={16} aria-hidden="true" />
            <span>Search or run a command</span>
            <kbd>⌘ / Ctrl K</kbd>
          </button>
          <button
            className="tln-tool tln-tool--theme"
            onClick={toggleTheme}
            title={theme === "dark" ? "Use light theme" : "Use dark theme"}
            aria-label="Toggle theme"
          >
            {theme === "dark" ? (
              <Sun size={16} aria-hidden="true" />
            ) : (
              <Moon size={16} aria-hidden="true" />
            )}
          </button>
          <Link
            href="/profile"
            className="tln-tool tln-tool--account"
            aria-label="Account"
            title="Your profile"
          >
            <UserRound size={16} aria-hidden="true" />
          </Link>
        </div>
      </header>
      {status === "error" && (
        <div className="tln-fault" role="alert">
          <strong>Story Lane could not reach this browser&rsquo;s storage.</strong>{" "}
          {bootError ?? "Unknown error."} Nothing you do will be saved until this clears. If the app
          is open in another tab, close it and reload.
          <button className="tln-btn" onClick={() => location.reload()}>
            Reload
          </button>
        </div>
      )}
    </>
  );
}
