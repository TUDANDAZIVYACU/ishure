import type { Metadata, Viewport } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { frFR } from "@clerk/localizations";
import "./globals.css";

export const metadata: Metadata = {
  title: "Suivi des frais scolaires",
  description: "Suivi des paiements des frais scolaires : soldes, reçus, impayés et rapports.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <ClerkProvider localization={frFR}>
      <html lang="fr" data-theme="corporate">
        <body className="min-h-screen bg-base-200 antialiased">{children}</body>
      </html>
    </ClerkProvider>
  );
}
