export default function Loader({
  label = "FADE IN:",
  inline = false,
  kind = "clap",
}: {
  label?: string;
  inline?: boolean;
  kind?: "clap" | "countdown" | "slug";
}) {
  if (kind === "countdown") {
    return (
      <div className="tln-loader" role="status" aria-label={label}>
        <span className="tln-countdown" aria-hidden="true">
          <span className="tln-countdown__hand" />
          <span className="tln-countdown__num" />
        </span>
        <span className="tln-loader__label">{label}</span>
      </div>
    );
  }
  if (kind === "slug") {
    return (
      <div className="tln-loader" role="status" aria-label="Loading editor">
        <span className="tln-slug" aria-hidden="true">
          <span className="tln-slug__text">INT. KITCHEN - NIGHT</span>
          <span className="tln-slug__caret" />
        </span>
      </div>
    );
  }
  return (
    <div className={`tln-loader${inline ? " tln-loader--inline" : ""}`} role="status">
      <span className="tln-clap" aria-hidden="true">
        <span className="tln-clap__slate" />
        <span className="tln-clap__body" />
      </span>
      <span className="tln-loader__label">{label}</span>
    </div>
  );
}
