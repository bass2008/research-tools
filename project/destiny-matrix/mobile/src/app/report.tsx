import { Redirect, useLocalSearchParams } from 'expo-router';

// Any matrix — another date, a saved or bought one — opens on the «Матрица» tab, with the bottom panel,
// as the site's matrix page takes another date; links from letters, payments and sign-in still say /report.
export default function Report() {
  const params = useLocalSearchParams<Record<string, string>>();
  return <Redirect href={{ pathname: '/matrix', params }} />;
}
