export function Logo({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect x="4" y="2" width="20" height="26" rx="3" fill="var(--accent)" />
      <rect x="8" y="8" width="12" height="2" rx="1" fill="var(--on-accent)" opacity=".75" />
      <rect x="8" y="13" width="9" height="2" rx="1" fill="var(--on-accent)" opacity=".75" />
      <circle cx="22" cy="22" r="7" fill="var(--bg)" stroke="var(--accent)" strokeWidth="2.5" />
      <path d="m19 22 2.2 2.2L25.4 20" fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
