import type { Metadata } from "next";
import LandingPage from "@/components/landing/LandingPage";

export const metadata: Metadata = {
  title: "Verity - Local-first legal document review",
  description:
    "Upload a contract, ask questions in plain English, and see the exact passage behind every answer. Files stay in your browser; only redacted text is sent for AI analysis.",
};

export default function HomePage() {
  return <LandingPage />;
}
