import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ENDPOINTS, apiFetch } from "./api";

/** Keep tag chips / contact detail / dashboard in sync after mutations. */
const invalidateTagRelated = (queryClient) => {
  queryClient.invalidateQueries({ queryKey: ["tags"] });
  queryClient.invalidateQueries({ queryKey: ["connections"] });
  queryClient.invalidateQueries({ queryKey: ["connection"] });
  queryClient.invalidateQueries({ queryKey: ["events"] });
  queryClient.invalidateQueries({ queryKey: ["event"] });
  queryClient.invalidateQueries({ queryKey: ["dashboard"] });
};

export const useTags = () => {
  return useQuery({
    queryKey: ["tags"],
    queryFn: () => apiFetch(ENDPOINTS.TAGS),
    staleTime: 30000,
  });
};

export const useCreateTag = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (tag) =>
      apiFetch(ENDPOINTS.TAGS, {
        method: "POST",
        body: JSON.stringify(tag),
      }),
    onSuccess: () => invalidateTagRelated(queryClient),
  });
};

export const useUpdateTag = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }) =>
      apiFetch(ENDPOINTS.TAG_DETAIL(id), {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    onSuccess: () => invalidateTagRelated(queryClient),
  });
};

export const useDeleteTag = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) =>
      apiFetch(ENDPOINTS.TAG_DETAIL(id), {
        method: "DELETE",
      }),
    onSuccess: () => invalidateTagRelated(queryClient),
  });
};
