// Root layout. Global CSS is imported here because Next requires it in a layout
// rather than an arbitrary module.
//
// The <div id="root"> wrapper is deliberate: styles.css sizes `html, body, #root`
// to full height, and that rule predates this migration. Reproducing the element
// the stylesheet already expects keeps the cascade byte-for-byte identical to the
// Bun build, instead of quietly rewriting layout rules during a toolchain change.
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@xyflow/react/dist/style.css";
import "../theme/tokens.css";
import "../styles.css";
import "../views/library/library.css";
import "../shell/shell.css";
import "../views/palette.css";
import "../views/boneyard/boneyard.css";
import "../views/research/research.css";

export const metadata: Metadata = {
  title: "Story Lane",
  applicationName: "Story Lane",
  description:
    "A little structure. A world of possibilities. Capture ideas, shape characters, and find your way into a story.",
  icons: {
    icon: { url: "/brand/story-lane-mark.svg?v=07", type: "image/svg+xml" },
    shortcut: "/brand/story-lane-mark.svg?v=07",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: "#243028",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link href="/fonts/screenplay.css" rel="stylesheet" />
        <script
          dangerouslySetInnerHTML={{
            __html:
              'try{document.documentElement.dataset.theme=localStorage.getItem("throughline:theme")==="dark"?"dark":"light"}catch{}',
          }}
        />
      </head>
      <body>
        <div id="root">{children}</div>
      </body>
    </html>
  );
}
