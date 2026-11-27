import { isNewYear } from '../native/contracts';
import { useRemote } from './useRemote';

// The server's New Year flags (api/app/newyear.py): read like any other data, so switching them needs no release.
// In January this file, components/NewYear.tsx, assets/newyear and their few calls go away whole.
export function useNewYear(): { design: boolean; sale: boolean } {
  const flags = useRemote('/newyear', isNewYear);
  return { design: flags.data?.design === true, sale: flags.data?.sale === true };
}
