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

  if (isLoading) return <ScreenState loading showBack={false} showSettings />;
  if (error && !contacts) return <ScreenState error={error} onRetry={refetch} showBack={false} showSettings />;

  return (
    <ScreenWrapper>
      <ScreenHeader variant="large" title="Map" showBack={false} />
      <ContactFilters filters={filters} />
      <ContactsMap
        contacts={contacts || NO_CONTACTS}
        filteredContacts={filters.filteredContacts}
        filtered={filters.hasFilters}
        onContactPress={openContact}
      />
    </ScreenWrapper>
  );
};

export default MapTab;
