export function LogoMark({ size = 26 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 26 26"
      aria-hidden="true"
      focusable="false"
    >
      <rect width="26" height="26" rx="5" fill="#2F5FB3" />
      <circle
        cx="11"
        cy="11"
        r="5.5"
        fill="none"
        stroke="#fff"
        strokeWidth="2.4"
      />
      <path
        d="M15 15l5.5 5.5"
        stroke="#fff"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M8.6 11.2l1.7 1.7 3.2-3.4"
        fill="none"
        stroke="#fff"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Logo({ href, label }: { href: string; label: string }) {
  return (
    <a className="logo" href={href} aria-label={label}>
      <LogoMark />
      Probevia
    </a>
  );
}
