import { createFileRoute } from "@tanstack/react-router";
import { LucentApp } from "@/components/cornea/LucentApp";

export const Route = createFileRoute("/")({
  component: Home,
});

function Home() {
  return <LucentApp />;
}
