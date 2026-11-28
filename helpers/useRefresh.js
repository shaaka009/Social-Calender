import { useCallback, useState } from "react";

/**
 * Pull-to-refresh state for a React Query `refetch` (or several).
 *
 *   const { refreshing, onRefresh } = useRefresh(refetch);
 *   <FlatList refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />} />
 *
 * Tracks its own spinner so background refetches don't flash the control.
 */
export default function useRefresh(...refetchers) {
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all(refetchers.filter(Boolean).map((fn) => fn()));
    } finally {
      setRefreshing(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, refetchers);

  return { refreshing, onRefresh };
}
