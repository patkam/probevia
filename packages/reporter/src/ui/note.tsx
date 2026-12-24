export function Note({ children }: { children: string }) {
  return (
    <p className="rounded border border-line bg-surface px-4 py-8 text-center text-[13px] text-muted wrap-anywhere">
      {children}
    </p>
  );
}
