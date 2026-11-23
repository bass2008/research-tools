import { useLocalSearchParams } from 'expo-router';
import { useApp } from '../../state/AppState';
import { useRemote } from '../../state/useRemote';
import { isIndividualOpen } from '../../native/contracts';
import { IndividualReport } from '../../components/IndividualReport';
import { Page, RemoteStatus } from '../../components/ui';

// A ready individual reading in the app's own reader: by its public address (the cabinet, «Для вас», the
// notifications) or by its number for its owner.
export default function IndividualReadingScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const { api } = useApp();
  const numeric = /^[1-9]\d*$/.test(id);
  const path = numeric ? `/individual-readings/${id}/open` : `/individual-readings/public/${id}/open`;
  const remote = useRemote(id ? path : null, isIndividualOpen, { accountScoped: true,
    load: () => api(path, isIndividualOpen, { method: 'POST', body: numeric ? { token: '' } : {} }) });
  if (!remote.data) return <Page newReading={false}><RemoteStatus {...remote} /></Page>;
  return <IndividualReport row={remote.data} />;
}
