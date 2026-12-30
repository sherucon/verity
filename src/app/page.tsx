import type { Metadata } from "next";
import LandingPage from "@/components/landing/LandingPage";

export const metadata: Metadata = {
  title: { absolute: "Verity - Local-first legal document review" },
  description:
    "Read any contract beside you, ask questions in plain English, and see the exact passage behind every answer. Files stay in your browser; only redacted text is sent for AI analysis.",
  alternates: { canonical: "/" },
};

export default function HomePage() {
  return <LandingPage />;
}
