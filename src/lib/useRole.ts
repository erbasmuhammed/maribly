import { reviewerKey } from "./reviewSession";
import { isMemberView } from "@/lib/accessMode";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { myRole } from "@/lib/users.functions";

/** Current user's role (shared cache with the app shell). AI-spending actions are owner-only. */
export function useRole() {
  const getRole = useServerFn(myRole);
  const role = useQuery({ queryKey: ["my-role"], queryFn: () => getRole(), enabled: !reviewerKey(), staleTime: 5 * 60_000 });
  const r = isMemberView() ? "viewer" : role.data?.role;
  return { role: r, isOwner: r === "owner", canEdit: r === "owner", loading: role.isLoading };
}
