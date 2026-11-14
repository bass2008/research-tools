const PATHS = {
  today: <><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M7 3v4M17 3v4M3 10h18M8 14h2M14 14h2M8 17h2" /></>,
  matrix: <><path d="M12 2 22 12 12 22 2 12Z" /><rect x="5" y="5" width="14" height="14" rx="1" /><circle cx="12" cy="12" r="2.5" /></>,
  pair: <><circle cx="8" cy="10" r="5" /><circle cx="16" cy="14" r="5" /></>,
  book: <><path d="M12 5C9 2 5 3 2 4v16c4-2 7-1 10 1 3-2 6-3 10-1V4c-3-1-7-2-10 1Z M12 5v16" /><path d="M5 8h4M5 12h4M15 8h4M15 12h4" /></>,
  account: <><circle cx="12" cy="8" r="4" /><path d="M4 21v-2a8 8 0 0 1 16 0v2" /></>,
} as const;

export type HeaderIconName = keyof typeof PATHS;

export default function HeaderIcon({ name }: { name: HeaderIconName }) {
  return (
    <svg className="hi" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}
