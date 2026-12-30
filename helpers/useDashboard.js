import { useQuery } from "@tanstack/react-query";
import { ENDPOINTS, apiFetch } from "./api";

const fetchDashboard = () => apiFetch(ENDPOINTS.DASHBOARD);

const useDashboard = () => {
  return useQuery({
    queryKey: ["dashboard"],
    queryFn: fetchDashboard,
    staleTime: 60 * 1000,
    retry: 1,
  });
};

export default useDashboard; 

const selectInvites = (dashboard) =>
  (dashboard?.notifications || []).filter((n) => n.type === "EVENT_INVITE" && n.event);

/** Pending event invites. The server keeps one notification for each until it's answered. */
export const useEventInvites = () => useQuery({
  queryKey: ["dashboard"],
  queryFn: fetchDashboard,
  staleTime: 60 * 1000,
  retry: 1,
  select: selectInvites,
});
