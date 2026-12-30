import type { Metadata } from "next";
import VerityApp from "@/components/VerityApp";

export const metadata: Metadata = {
  title: "New review",
};

export default function NewChatPage() {
  return <VerityApp initialSessionId={null} />;
}
