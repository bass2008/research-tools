import { useLocalSearchParams } from 'expo-router';
import { PairChapterReader } from '../components/PairReading';

// A chapter of the couple's reading, read on its own screen as the personal reading's chapters are
export default function PairChapter() {
  const params = useLocalSearchParams<{ a?: string; b?: string; chapter?: string; id?: string; first?: string; partner?: string; an?: string; bn?: string }>();
  return <PairChapterReader dates={{ a: params.a ?? '', b: params.b ?? '' }} id={params.id ? Number(params.id) : undefined}
    chapter={params.chapter} firstName={params.first} partnerName={params.partner} typed={{ a: params.an, b: params.bn }} />;
}
