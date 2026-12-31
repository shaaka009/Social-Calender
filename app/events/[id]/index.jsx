import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Toast from 'react-native-root-toast';
import ContactAvatar from '../../../components/contacts/ContactAvatar';
import ReportModal from '../../../components/contacts/ReportModal';
import CustomButton from '../../../components/CustomButton';
import { formatDateRange } from '../../../components/events/eventDates';
import useEventDetail, { eventDetailKey, isVirtualEventId } from '../../../components/events/useEventDetail';
import HeaderTextButton from '../../../components/HeaderTextButton';
import MoreMenu from '../../../components/MoreMenu';
import ScreenHeader from '../../../components/ScreenHeader';
import ScreenState from '../../../components/ScreenState';
import ScreenWrapper from '../../../components/ScreenWrapper';
import { EVENT_TYPES } from '../../../constants/eventTypes';
import { screenPadding, spacing, tagPill, useTheme } from '../../../constants/theme';
import { ENDPOINTS, apiFetch } from '../../../helpers/api';
import { getPersonAvatarColors, getPersonInitials } from '../../../helpers/avatar';
import { readableTextOn } from '../../../helpers/color';
import { confirmDestructive } from '../../../helpers/confirm';
import { useBlockPerson } from '../../../helpers/useBlocks';
import useContacts from '../../../helpers/useContacts';
import { useTags } from '../../../helpers/useTags';
import { useOneShot, useSubmitGuard } from '../../../helpers/useSubmitGuard';

const PERSON_AVATAR = 64;
const INVITE_LABELS = { pending: 'Invited', accepted: 'Accepted', declined: 'Declined' };

const personName = (person) => (
  `${person?.first_name || ''} ${person?.last_name || ''}`.trim() || person?.email || 'Unknown'
);

const EventDetailsScreen = () => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { id } = useLocalSearchParams();
  const eventId = Array.isArray(id) ? id[0] : id;

  const queryClient = useQueryClient();
  const { isSubmitting: isDeleting, run } = useSubmitGuard();
  const { isSubmitting: isResponding, run: runInvite } = useSubmitGuard();
  const goOnce = useOneShot();

  // Snapshot kept after deletion so the screen doesn't refetch/flip to "not found" while popping.
  const [deletedEvent, setDeletedEvent] = React.useState(null);
  const [selectedIds, setSelectedIds] = React.useState([]);
  const [reporting, setReporting] = React.useState(false);
  const [reportedGuest, setReportedGuest] = React.useState(null);
  const { blockPerson, isBlocking } = useBlockPerson();
  const query = useEventDetail(deletedEvent ? null : eventId);
  const event = deletedEvent || query.data;
  const { isLoading, error, refetch } = query;

  const hasPeople = Boolean(event?.people?.length || event?.person || event?.host);
  const { data: contacts = [] } = useContacts({ enabled: hasPeople });
  const { data: allTags = [] } = useTags();

  const connectionByPersonId = React.useMemo(() => {
    const map = {};
    contacts.forEach((conn) => {
      if (conn?.target?.id != null) map[conn.target.id] = conn;
    });
    return map;
  }, [contacts]);

  if (isLoading) {
    return <ScreenState loading title="Event Details" />;
  }
  if (error && (error.status === 404 || !event)) {
    return error.status === 404
      ? <ScreenState message="This event no longer exists." title="Event Details" />
      : <ScreenState error={error} onRetry={refetch} title="Event Details" />;
  }
  if (!event) {
    return <ScreenState message="This event no longer exists." title="Event Details" />;
  }

  const isImmutable = Boolean(event.is_virtual) || isVirtualEventId(eventId);
  const isGuest = Boolean(event.invite_status);
  const isPending = event.invite_status === 'pending';
  const people = Array.isArray(event.people) ? event.people.filter((p) => p?.id != null) : [];
  const showPersonRow = Boolean(event.person) && !people.some((p) => p.id === event.person.id);
  const displayNameFor = (person) => connectionByPersonId[person.id]?.nickname || personName(person);
  const inviteStatus = Object.fromEntries((event.invites || []).map((i) => [i.person_id, i.status]));
  const guests = isImmutable ? [] : people.filter((p) => (
    inviteStatus[p.id] || (p.is_app_user && connectionByPersonId[p.id]?.is_mutual)
  ));
  const uninvited = guests.filter((p) => !inviteStatus[p.id]);
  const eventType = EVENT_TYPES.find((t) => t.value === event.type);
  const dateText = event.start_date ? formatDateRange(event.start_date, event.end_date, 'long') : '—';

  const handleDelete = async () => {
    if (isImmutable || isDeleting) return;
    const action = isPending ? 'Decline' : isGuest ? 'Leave' : 'Delete';
    const confirmed = await confirmDestructive({
      title: `${action} ${event.title || 'this event'}?`,
      message: isGuest
        ? "The host will see that you declined, and you can't rejoin from this invite."
        : event.invites?.length
          ? "This removes it for your guests too and can't be undone."
          : "This can't be undone.",
      confirmLabel: action,
    });
    if (!confirmed) return;
    run(async () => {
      try {
        if (isPending) await apiFetch(`${ENDPOINTS.EVENT_DETAIL(eventId)}decline/`, { method: 'POST' });
        else await apiFetch(ENDPOINTS.EVENT_DETAIL(eventId), { method: 'DELETE' });
        Toast.show(isPending ? 'Invite declined' : isGuest ? 'You left the event' : 'Event deleted successfully', {
          duration: Toast.durations.LONG,
          position: Toast.positions.BOTTOM,
          backgroundColor: theme.colors.success,
        });
        setDeletedEvent(event);
        queryClient.invalidateQueries({ queryKey: ['events'] });
        queryClient.invalidateQueries({ queryKey: ['dashboard'] });
        queryClient.removeQueries({ queryKey: eventDetailKey(eventId) });
        goOnce(() => (isPending && router.canGoBack() ? router.back() : router.dismissTo('/events')));
      } catch (err) {
        Toast.show(err.message || 'Failed to delete event', {
          duration: Toast.durations.LONG,
          position: Toast.positions.BOTTOM,
          backgroundColor: theme.colors.error,
        });
      }
    });
  };

  const sendInviteAction = (action, body, success) => runInvite(async () => {
    try {
      const updated = await apiFetch(`${ENDPOINTS.EVENT_DETAIL(eventId)}${action}/`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      queryClient.setQueryData(eventDetailKey(eventId), updated);
      queryClient.invalidateQueries({ queryKey: ['events'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      const tagName = action === 'accept' ? updated?.tags?.[0]?.name : null;
      const host = event.host?.first_name || 'the host';
      Toast.show(tagName ? `Tagged ${tagName} because ${host} is under that tag. You can change it.` : success, {
        duration: Toast.durations.LONG,
        position: Toast.positions.BOTTOM,
        backgroundColor: theme.colors.success,
      });
    } catch (err) {
      Toast.show(err.message || 'Something went wrong. Please try again.', {
        duration: Toast.durations.LONG,
        position: Toast.positions.BOTTOM,
        backgroundColor: theme.colors.error,
      });
    }
  });

  const selected = uninvited.filter((person) => selectedIds.includes(person.id));
  const allSelected = uninvited.length > 0 && selected.length === uninvited.length;
  const toggleSelected = (personId) => {
    setSelectedIds((ids) => (ids.includes(personId) ? ids.filter((id) => id !== personId) : [...ids, personId]));
  };

  // One request per person, so each invite counts against the server's rate limit.
  const inviteSelected = () => runInvite(async () => {
    let sent = 0;
    let failure = null;
    try {
      for (const person of selected) {
        const updated = await apiFetch(`${ENDPOINTS.EVENT_DETAIL(eventId)}invite/`, {
          method: 'POST',
          body: JSON.stringify({ person_id: person.id }),
        });
        queryClient.setQueryData(eventDetailKey(eventId), updated);
        sent += 1;
      }
    } catch (err) {
      failure = err.message || 'Something went wrong. Please try again.';
      queryClient.invalidateQueries({ queryKey: eventDetailKey(eventId) });
    }
    if (sent) {
      const invited = new Set(selected.slice(0, sent).map((person) => person.id));
      setSelectedIds((ids) => ids.filter((id) => !invited.has(id)));
      queryClient.invalidateQueries({ queryKey: ['events'] });
    }
    Toast.show(
      failure
        ? `Invited ${sent} of ${selected.length}. ${failure}`
        : `Invited ${sent} ${sent === 1 ? 'person' : 'people'}`,
      {
        duration: Toast.durations.LONG,
        position: Toast.positions.BOTTOM,
        backgroundColor: failure ? theme.colors.error : theme.colors.success,
      },
    );
  });

  return (
    <ScreenWrapper>
      <ScreenHeader
        title="Event Details"
        right={!isImmutable && !isGuest ? (
          <HeaderTextButton title="Edit" onPress={() => router.push(`/events/${eventId}/edit`)} />
        ) : null}
      />

      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.contentContainer}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        <Text style={styles.eventTitle} accessibilityRole="header">{event.title}</Text>
        <View style={styles.badge}>
          <Ionicons name={eventType?.icon || 'calendar-outline'} size={18} color={theme.colors.textDark} />
          <Text style={styles.badgeText}>{eventType?.label || 'Event'}</Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle} accessibilityRole="header">Event Information</Text>
          <InfoRow label="Date(s)" value={dateText} />
          {isGuest ? (
            <>
              <InfoRow
                label="Host"
                value={displayNameFor(event.host)}
                onPress={
                  connectionByPersonId[event.host.id]
                    ? () => router.push(`/contacts/${connectionByPersonId[event.host.id].id}`)
                    : undefined
                }
              />
              <InfoRow label="Your invite" value={isPending ? 'Awaiting reply' : INVITE_LABELS[event.invite_status]} />
            </>
          ) : null}
          {showPersonRow && (
            <InfoRow
              label="Associated Contact"
              value={displayNameFor(event.person)}
              onPress={
                connectionByPersonId[event.person.id]
                  ? () => router.push(`/contacts/${connectionByPersonId[event.person.id].id}`)
                  : undefined
              }
            />
          )}
        </View>

        {event.notes ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle} accessibilityRole="header">Notes</Text>
            <Text style={styles.notes}>{event.notes}</Text>
          </View>
        ) : null}

        {event.guest_note ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle} accessibilityRole="header">Note for guests</Text>
            <Text style={styles.notes}>{event.guest_note}</Text>
          </View>
        ) : null}

        {isImmutable ? (
          <View style={styles.section}>
            <Text style={styles.notes}>
              This birthday is auto-generated from the contact&apos;s birthday. Edit it from the contact profile.
            </Text>
          </View>
        ) : null}

        {event.guests?.length ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle} accessibilityRole="header">Other guests</Text>
            {event.guests.map((guest) => {
              const connId = connectionByPersonId[guest.id]?.id;
              const name = displayNameFor(guest);
              return (
                <View key={guest.id} style={[styles.infoRow, styles.inviteRow]}>
                  <Pressable
                    style={({ pressed }) => [styles.guest, pressed && styles.pressed]}
                    onPress={() => router.push(`/contacts/${connId}`)}
                    disabled={!connId}
                    accessibilityRole={connId ? 'button' : 'text'}
                    accessibilityLabel={connId ? `View ${name}` : name}
                  >
                    <ContactAvatar person={guest} />
                    <Text style={[styles.inviteName, connId && styles.valueLink]}>{name}</Text>
                  </Pressable>
                  <MoreMenu
                    disabled={isBlocking}
                    accessibilityLabel={`More options for ${name}`}
                    actions={[
                      { label: 'Report', icon: 'flag-outline', onPress: () => setReportedGuest(guest) },
                      { label: 'Block', icon: 'ban-outline', onPress: () => blockPerson(guest) },
                    ]}
                  />
                </View>
              );
            })}
          </View>
        ) : null}

        {people.length ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle} accessibilityRole="header">People</Text>
            <View style={styles.peopleGrid}>
              {people.map((p) => {
                const connId = connectionByPersonId[p.id]?.id;
                const name = displayNameFor(p);
                const colors = getPersonAvatarColors(p);
                const photo = p.profile_picture_url;
                const face = photo ? (
                  <Image
                    source={{ uri: photo }}
                    style={styles.personAvatar}
                    contentFit="cover"
                    accessible={false}
                  />
                ) : (
                  <View style={[styles.personAvatar, styles.personAvatarFallback, { backgroundColor: colors.bg }]}>
                    <Text
                      style={[styles.personInitials, { color: colors.fg }]}
                      maxFontSizeMultiplier={1.3}
                      accessible={false}
                    >
                      {getPersonInitials(p)}
                    </Text>
                  </View>
                );
                const body = (
                  <>
                    {face}
                    <Text style={styles.personName} numberOfLines={1}>{name}</Text>
                  </>
                );
                if (!connId) {
                  return <View key={p.id} style={styles.personCell}>{body}</View>;
                }
                return (
                  <Pressable
                    key={p.id}
                    style={({ pressed }) => [styles.personCell, pressed && styles.pressed]}
                    onPress={() => router.push(`/contacts/${connId}`)}
                    accessibilityRole="button"
                    accessibilityLabel={`View ${name}`}
                  >
                    {body}
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {guests.length ? (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle} accessibilityRole="header">Invitations</Text>
              {uninvited.length > 1 ? (
                <HeaderTextButton
                  title={allSelected ? 'Clear' : 'Select all'}
                  disabled={isResponding}
                  onPress={() => setSelectedIds(allSelected ? [] : uninvited.map((person) => person.id))}
                />
              ) : null}
            </View>
            <Text style={styles.hint}>
              Guests see the event and who&apos;s coming. Your notes and tags stay private.
            </Text>
            {guests.map((p) => {
              const name = displayNameFor(p);
              const status = inviteStatus[p.id];
              if (status) return <InfoRow key={p.id} label={name} value={INVITE_LABELS[status]} />;
              const checked = selectedIds.includes(p.id);
              return (
                <Pressable
                  key={p.id}
                  style={({ pressed }) => [styles.infoRow, styles.inviteRow, pressed && styles.pressed]}
                  onPress={() => toggleSelected(p.id)}
                  disabled={isResponding}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked, disabled: isResponding }}
                  accessibilityLabel={name}
                >
                  <Text style={styles.inviteName}>{name}</Text>
                  <Ionicons
                    name={checked ? 'checkmark-circle' : 'ellipse-outline'}
                    size={24}
                    color={checked ? theme.colors.primaryDark : theme.colors.textLight}
                  />
                </Pressable>
              );
            })}
            {uninvited.length ? (
              <CustomButton
                title={selected.length > 1 ? `Invite ${selected.length}` : 'Invite'}
                onPress={inviteSelected}
                loading={isResponding}
                disabled={!selected.length}
              />
            ) : null}
          </View>
        ) : null}

        {isGuest && !isPending ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle} accessibilityRole="header">Tags</Text>
            <Text style={styles.hint}>Your tags for this event. You can change them.</Text>
            <View style={styles.chipContainer}>
              {allTags.map((tag) => {
                const selected = (event.tags || []).some((item) => item.id === tag.id);
                const tagColor = tag.color || theme.colors.textLight;
                return (
                  <Pressable
                    key={tag.id}
                    onPress={() => {
                      const next = selected
                        ? (event.tags || []).filter((item) => item.id !== tag.id).map((item) => item.id)
                        : [...(event.tags || []).map((item) => item.id), tag.id];
                      runInvite(async () => {
                        try {
                          const updated = await apiFetch(ENDPOINTS.EVENT_DETAIL(eventId), {
                            method: 'PATCH',
                            body: JSON.stringify({ tag_ids: next }),
                          });
                          queryClient.setQueryData(eventDetailKey(eventId), updated);
                          queryClient.invalidateQueries({ queryKey: ['events'] });
                        } catch (err) {
                          Toast.show(err.message || 'Could not update tags', {
                            duration: Toast.durations.LONG,
                            position: Toast.positions.BOTTOM,
                            backgroundColor: theme.colors.error,
                          });
                        }
                      });
                    }}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: selected }}
                    accessibilityLabel={`Tag ${tag.name}`}
                    style={[styles.tag, { backgroundColor: selected ? tagColor : 'transparent', borderWidth: 1, borderColor: tagColor }]}
                  >
                    <Text style={[styles.tagText, { color: selected ? readableTextOn(tagColor) : theme.colors.textLight }]}>{tag.name}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : event.tags?.length ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle} accessibilityRole="header">Tags</Text>
            <View style={styles.chipContainer}>
              {event.tags.map((tag) => {
                const tagColor = tag.color || theme.colors.textLight;
                return (
                  <View key={tag.id} style={[styles.tag, { backgroundColor: tagColor }]}>
                    <Text style={[styles.tagText, { color: readableTextOn(tagColor) }]}>{tag.name}</Text>
                  </View>
                );
              })}
            </View>
          </View>
        ) : null}

        {isPending ? (
          <View style={styles.section}>
            <Text style={styles.hint}>If you accept, other guests who accepted will see your name and photo.</Text>
            <CustomButton
              title="Accept"
              onPress={() => sendInviteAction('accept', {}, 'Added to your calendar')}
              loading={isResponding}
              disabled={isDeleting}
            />
            <CustomButton
              title="Decline"
              variant="outline"
              onPress={handleDelete}
              loading={isDeleting}
              disabled={isResponding}
            />
          </View>
        ) : null}

        {!isImmutable && !isPending ? (
          <CustomButton
            title={isGuest ? 'Leave Event' : 'Delete Event'}
            variant="text"
            onPress={handleDelete}
            loading={isDeleting}
            style={styles.deleteButton}
            textStyle={styles.deleteText}
          />
        ) : null}

        {isGuest ? (
          <CustomButton
            title="Report Event"
            variant="text"
            icon="flag-outline"
            onPress={() => setReporting(true)}
            disabled={isDeleting || isResponding}
            textStyle={styles.deleteText}
          />
        ) : null}
      </ScrollView>
      {reportedGuest ? <ReportModal person={reportedGuest} onClose={() => setReportedGuest(null)} /> : null}
      {reporting ? <ReportModal person={event.host} eventId={event.id} onClose={() => setReporting(false)} /> : null}
    </ScreenWrapper>
  );
};

const InfoRow = ({ label, value, onPress }) => {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const content = (
    <>
      <Text style={styles.label}>{label}</Text>
      <Text style={[styles.value, onPress && styles.valueLink]}>{value}</Text>
    </>
  );
  if (!onPress) {
    return <View style={styles.infoRow} accessible accessibilityLabel={`${label}: ${value}`}>{content}</View>;
  }
  return (
    <Pressable
      style={({ pressed }) => [styles.infoRow, pressed && styles.pressed]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
    >
      {content}
    </Pressable>
  );
};

const createStyles = (theme) => StyleSheet.create({
  container: {
    flex: 1,
  },
  contentContainer: {
    padding: screenPadding,
    paddingBottom: spacing.huge,
    gap: spacing.xxl,
  },
  eventTitle: {
    ...theme.typography.title,
    color: theme.colors.text,
    textAlign: 'center',
    marginTop: spacing.md,
  },
  badge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: theme.radius.lg,
    backgroundColor: theme.colors.primaryLight,
  },
  badgeText: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fonts.medium,
    color: theme.colors.textDark,
  },
  section: {
    gap: spacing.md,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.md,
  },
  sectionTitle: {
    ...theme.typography.subheading,
    color: theme.colors.text,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.lg,
    minHeight: theme.hitTarget,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  label: {
    ...theme.typography.body,
    color: theme.colors.textLight,
  },
  value: {
    ...theme.typography.body,
    flex: 1,
    flexShrink: 1,
    textAlign: 'right',
    color: theme.colors.text,
    fontWeight: theme.fonts.medium,
  },
  valueLink: {
    color: theme.colors.primaryDark,
  },
  notes: {
    ...theme.typography.body,
    color: theme.colors.text,
  },
  hint: {
    ...theme.typography.bodySmall,
    color: theme.colors.textLight,
  },
  inviteRow: {
    alignItems: 'center',
  },
  guest: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  inviteName: {
    ...theme.typography.body,
    flex: 1,
    color: theme.colors.text,
  },
  pressed: {
    opacity: 0.6,
  },
  deleteButton: {
    alignSelf: 'center',
    marginTop: spacing.xxl,
    minWidth: 200,
  },
  deleteText: {
    color: theme.colors.dangerText,
  },
  chipContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  tag: {
    ...tagPill,
  },
  tagText: {
    fontSize: theme.fontSize.sm,
  },
  peopleGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: spacing.lg,
  },
  personCell: {
    width: '33.33%',
    alignItems: 'center',
    paddingHorizontal: spacing.xs,
    gap: spacing.xs,
  },
  personAvatar: {
    width: PERSON_AVATAR,
    height: PERSON_AVATAR,
    borderRadius: PERSON_AVATAR / 2,
  },
  personAvatarFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  personInitials: {
    fontSize: theme.fontSize.xxl,
    fontWeight: theme.fonts.semibold,
  },
  personName: {
    ...theme.typography.caption,
    color: theme.colors.text,
    textAlign: 'center',
  },
});

export default EventDetailsScreen;
