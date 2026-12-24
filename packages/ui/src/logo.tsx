export function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="6" className="fill-primary" />
      <path d="M6 7h16v13H6z" fill="#dcd3ff" />
      <path
        d="M14 12v15.5l4.2-4.1H25z"
        className="stroke-primary"
        fill="#fff"
        strokeWidth="2"
        paintOrder="stroke"
      />
    </svg>
  );
}
