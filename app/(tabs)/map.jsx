import { router } from 'expo-router';
import React from 'react';
import ScreenHeader from '../../components/ScreenHeader';
import ScreenState from '../../components/ScreenState';
import ScreenWrapper from '../../components/ScreenWrapper';
import ContactFilters, { useContactFilters } from '../../components/contacts/ContactFilters';
import ContactsMap from '../../components/contacts/ContactsMap';
import useContacts from '../../helpers/useContacts';

const NO_CONTACTS = [];

const openContact = (contact) => router.push(`/contacts/${contact.id}`);

const MapTab = () => {
  const { data: contacts, isLoading, error, refetch } = useContacts();
  const filters = useContactFilters(contacts || NO_CONTACTS);

  if (isLoading) return <ScreenState loading showBack={false} />;
  if (error && !contacts) return <ScreenState error={error} onRetry={refetch} showBack={false} />;

  return (
    // Resizing the map for the keyboard would shift its view.
    <ScreenWrapper keyboardAvoiding={false}>
      <ScreenHeader variant="large" title="Map" showBack={false} />
      <ContactFilters filters={filters} />
      <ContactsMap
        contacts={contacts || NO_CONTACTS}
        filteredContacts={filters.filteredContacts}
        onContactPress={openContact}
      />
    </ScreenWrapper>
  );
};

export default MapTab;
