import type { Metadata, Viewport } from "next";
import { EB_Garamond, Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import ErrorBoundary from "@/components/ErrorBoundary";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const ebGaramond = EB_Garamond({
  variable: "--font-eb-garamond",
  subsets: ["latin"],
});

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : "https://verity.sherucon.me");

const siteDescription =
  "Read any contract beside you, ask questions in plain English, and see the exact passage behind every answer. Files stay in your browser; only redacted text is sent for AI analysis.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Verity - Local-first legal document review",
    template: "%s | Verity",
  },
  description: siteDescription,
  applicationName: "Verity",
  keywords: [
    "legal document review",
    "contract review",
    "PDF Q&A",
    "legal citations",
    "local-first",
    "privacy",
  ],
  openGraph: {
    type: "website",
    locale: "en_US",
    url: "/",
    siteName: "Verity",
    title: "Verity - Read any contract. See the exact clause.",
    description: siteDescription,
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "Verity - Read any contract, ask in plain English, and see the exact clause behind every answer.",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Verity - Read any contract. See the exact clause.",
    description: siteDescription,
    images: ["/og-image.png"],
  },
};

export const viewport: Viewport = {
  themeColor: "#fbfaf6",
  colorScheme: "light",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${ebGaramond.variable} antialiased`}
      >
        <ErrorBoundary>
          {children}
        </ErrorBoundary>
      </body>
    </html>
  );
}
