import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ENDPOINTS, apiFetch } from '../../helpers/api';

export const eventDetailKey = (eventId) => ['event', String(eventId)];

// Virtual events (e.g. auto-generated birthdays) only exist in list responses.
export const isVirtualEventId = (eventId) => String(eventId ?? '').startsWith('virtual-');

const LIST_SOURCES = [
  { queryKey: ['events'], select: (data) => data },
  { queryKey: ['dashboard'], select: (data) => data?.events },
];

const findInListCaches = (queryClient, eventId) => {
  const target = String(eventId);
  for (const source of LIST_SOURCES) {
    const list = source.select(queryClient.getQueryData(source.queryKey));
    if (!Array.isArray(list)) continue;
    const match = list.find((candidate) => String(candidate?.id) === target);
    if (match) {
      return { event: match, updatedAt: queryClient.getQueryState(source.queryKey)?.dataUpdatedAt };
    }
  }
  return null;
};

const notFoundError = () => {
  const error = new Error('This event no longer exists.');
  error.status = 404;
  return error;
};

/**
 * Single source for ['event', id]: the EVENT_DETAIL response, seeded from the
 * ['events'] list cache (same serializer). Virtual events are resolved from the
 * list since the detail endpoint can't serve them.
 */
export default function useEventDetail(eventId) {
  const queryClient = useQueryClient();
  const isVirtual = isVirtualEventId(eventId);

  return useQuery({
    queryKey: eventDetailKey(eventId),
    queryFn: async () => {
      if (!isVirtual) return apiFetch(ENDPOINTS.EVENT_DETAIL(eventId));

      const cached = findInListCaches(queryClient, eventId);
      if (cached) return cached.event;
      const events = await queryClient.fetchQuery({
        queryKey: ['events'],
        queryFn: () => apiFetch(ENDPOINTS.EVENTS),
        staleTime: 60 * 1000,
      });
      const match = Array.isArray(events)
        ? events.find((candidate) => String(candidate?.id) === String(eventId))
        : null;
      if (!match) throw notFoundError();
      return match;
    },
    initialData: () => findInListCaches(queryClient, eventId)?.event,
    initialDataUpdatedAt: () => findInListCaches(queryClient, eventId)?.updatedAt,
    enabled: Boolean(eventId),
    staleTime: 60 * 1000,
    retry: (failureCount, error) => error?.status !== 404 && failureCount < 2,
  });
}
