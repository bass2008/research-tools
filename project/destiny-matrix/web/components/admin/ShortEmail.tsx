// an address in an admin table takes 24 characters at most, the rest behind «…»; the whole one shows on hover and stays
// in the page's text, so search and copying still see it
export default function ShortEmail({ email }: { email: string | null | undefined }) {
  if (!email) return <>—</>;
  return <span className="short-email" title={email}>{email}</span>;
}
