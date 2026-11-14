import { MyDays } from '../components/MyDays';
import { useMe } from '../state/Me';

export default function MyDaysScreen() {
  const { me } = useMe();
  return <MyDays key={me?.birth ?? ''} birth={me?.birth ?? ''} />;
}
