import { router } from 'expo-router';
import React from 'react';
import ScreenHeader from '../../components/ScreenHeader';
import ScreenState from '../../components/ScreenState';
import ScreenWrapper from '../../components/ScreenWrapper';
import ContactsMap from '../../components/contacts/ContactsMap';
import useContacts from '../../helpers/useContacts';

const openContact = (contact) => router.push(`/contacts/${contact.id}`);

const MapTab = () => {
  const { data: contacts, isLoading, error, refetch } = useContacts();

  if (isLoading) return <ScreenState loading showBack={false} />;
  if (error && !contacts) return <ScreenState error={error} onRetry={refetch} showBack={false} />;

  return (
    <ScreenWrapper keyboardAvoiding={false}>
      <ScreenHeader variant="large" title="Map" showBack={false} />
      <ContactsMap contacts={contacts || []} onContactPress={openContact} />
    </ScreenWrapper>
  );
};

export default MapTab;
