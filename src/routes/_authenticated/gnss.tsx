import { createFileRoute, Navigate } from "@tanstack/react-router";

// The GNSS interference map became the maritime incident map; old links open it filtered to GNSS interference.
// The redirect happens in the browser (a server-side redirect here left the server and client renders apart).
export const Route = createFileRoute("/_authenticated/gnss")({
  component: () => <Navigate to="/map" search={{ type: "gnss" }} replace />,
});
