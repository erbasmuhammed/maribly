import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/export")({
  beforeLoad: () => { throw redirect({ to: "/settings", search: { tab: "export" } }); },
});
