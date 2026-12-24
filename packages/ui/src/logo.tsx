export function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true">
      <rect
        x="1"
        y="1"
        width="26"
        height="26"
        rx="7"
        className="fill-primary"
      />
      <path
        d="M9 19V9h5.5a3.5 3.5 0 0 1 0 7H9"
        fill="none"
        stroke="#fff"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="19.5" cy="19.5" r="1.8" fill="#fff" />
    </svg>
  );
}
