import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { Alert } from 'react-native';
import { ENDPOINTS, apiFetch } from './api';
import { confirmDestructive } from './confirm';
import { useSubmitGuard } from './useSubmitGuard';

const AFFECTED_KEYS = ['blocks', 'connections', 'dashboard', 'events', 'event', 'interactions', 'userSearch', 'contactSuggestions'];

const useInvalidateAfterBlockChange = () => {
  const queryClient = useQueryClient();
  return useCallback(() => {
    AFFECTED_KEYS.forEach((key) => queryClient.invalidateQueries({ queryKey: [key] }));
  }, [queryClient]);
};

export const useBlocks = () => useQuery({
  queryKey: ['blocks'],
  queryFn: () => apiFetch(ENDPOINTS.BLOCKS),
});

/** Confirm, then block an app user. Resolves true once they are blocked. */
export const useBlockPerson = () => {
  const invalidate = useInvalidateAfterBlockChange();
  const { isSubmitting, run } = useSubmitGuard();

  const blockPerson = useCallback(async (person) => {
    if (isSubmitting) return false;
    const name = `${person.first_name || ''} ${person.last_name || ''}`.trim() || 'this person';
    const confirmed = await confirmDestructive({
      title: `Block ${name}?`,
      message: "You'll be removed from each other's contacts and won't be able to find or add each other or see each other on event guest lists. Any photos in your shared gallery will be deleted. They won't be notified. You can unblock them in Settings.",
      confirmLabel: 'Block',
    });
    if (!confirmed) return false;
    return run(async () => {
      try {
        await apiFetch(ENDPOINTS.BLOCKS, {
          method: 'POST',
          body: JSON.stringify({ person_id: person.id }),
        });
        invalidate();
        return true;
      } catch (err) {
        Alert.alert('Error', err.message || 'Failed to block');
        return false;
      }
    });
  }, [invalidate, isSubmitting, run]);

  return { blockPerson, isBlocking: isSubmitting };
};

export const useUnblock = () => {
  const invalidate = useInvalidateAfterBlockChange();
  const { isSubmitting, run } = useSubmitGuard();

  const unblock = (blockId) => run(async () => {
    try {
      await apiFetch(`${ENDPOINTS.BLOCKS}${blockId}/`, { method: 'DELETE' });
      invalidate();
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to unblock');
    }
  });

  return { unblock, isUnblocking: isSubmitting };
};
