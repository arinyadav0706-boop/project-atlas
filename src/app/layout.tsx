import type { Metadata } from "next";
import { Google_Sans_Flex, Inter, JetBrains_Mono } from "next/font/google";
import { ToasterHost } from "@/shared/components/ui/toaster-host";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

// Stitch drew Home and Projects in Google Sans Flex and the other screens in
// Inter; each screen keeps its own (RouteFont).
const googleSansFlex = Google_Sans_Flex({
  subsets: ["latin"],
  variable: "--font-gsans",
  display: "swap",
  preload: false,
  // Next has no size metrics for it, so it can't build a matched fallback.
  adjustFontFallback: false,
});

// Issue keys and code only (DESIGN.md, Type).
const jetBrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "EAGLES",
  description: "Enterprise Agile Governance, Lifecycle & Execution System",
};

// Apply the stored theme before first paint to avoid a flash of the wrong
// theme. Light is the default; dark only when explicitly chosen.
const themeScript = `try{if(localStorage.getItem('theme')==='dark'){document.documentElement.classList.add('dark')}}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // `themeScript` adds a class before React starts, so the two can differ here.
    <html
      lang="en"
      className={`${inter.variable} ${googleSansFlex.variable} ${jetBrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="font-sans antialiased">
        {children}
        <ToasterHost />
      </body>
    </html>
  );
}
