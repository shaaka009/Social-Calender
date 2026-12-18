import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { ENDPOINTS, apiFetch } from './api';

/** Interactions with one person: ones I logged, plus ones they shared with me. */
export const useInteractions = (personId, queryOptions = {}) => useQuery({
  queryKey: ['interactions', personId],
  queryFn: () => apiFetch(`${ENDPOINTS.INTERACTIONS}?target=${personId}`),
  enabled: Boolean(personId),
  ...queryOptions,
});

// The server recomputes last_contact_date after every write.
const useInvalidateAfterInteractionWrite = () => {
  const queryClient = useQueryClient();
  return useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['interactions'] });
    queryClient.invalidateQueries({ queryKey: ['connections'] });
    queryClient.invalidateQueries({ queryKey: ['connection'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  }, [queryClient]);
};

export const useCreateInteraction = () => {
  const invalidate = useInvalidateAfterInteractionWrite();
  return useMutation({
    mutationFn: (body) => apiFetch(ENDPOINTS.INTERACTIONS, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
    onSuccess: invalidate,
  });
};

export const useUpdateInteraction = () => {
  const invalidate = useInvalidateAfterInteractionWrite();
  return useMutation({
    mutationFn: ({ id, ...fields }) => apiFetch(`${ENDPOINTS.INTERACTIONS}${id}/`, {
      method: 'PATCH',
      body: JSON.stringify(fields),
    }),
    onSuccess: invalidate,
  });
};

export const useDeleteInteraction = () => {
  const invalidate = useInvalidateAfterInteractionWrite();
  return useMutation({
    mutationFn: (id) => apiFetch(`${ENDPOINTS.INTERACTIONS}${id}/`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
};
