import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Treadlight Solar Survey",
  description: "On-site solar survey capture for TreadLighter survey engineers.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Survey engineers work on phones/tablets on a roof; allow zoom.
  maximumScale: 5,
};

// Applies the saved (or system) theme before first paint to avoid a flash.
const themeInitScript = `
try {
  var t = localStorage.getItem("theme");
  if (t === "dark" || (!t && window.matchMedia("(prefers-color-scheme: dark)").matches)) {
    document.documentElement.classList.add("dark");
  }
} catch (e) {}
`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en-GB" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
