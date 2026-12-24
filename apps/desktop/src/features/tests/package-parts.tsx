import type { PackageNeeds, PackedKind } from "@probevia/protocol";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

const needKinds = [
  "environments",
  "targets",
  "variables",
  "secrets",
  "pools",
] as const satisfies readonly (keyof PackageNeeds)[];

export const hasNeeds = (needs: PackageNeeds) =>
  needKinds.some((kind) => needs[kind].length > 0);

export function NeedsList({ needs }: { needs: PackageNeeds }) {
  const { t } = useTranslation("tests");
  return (
    <ul className="flex select-text flex-col gap-1">
      {needKinds
        .filter((kind) => needs[kind].length > 0)
        .map((kind) => (
          <li key={kind} className="[overflow-wrap:anywhere]">
            {`${t(`need.${kind}`)}: `}
            <span className="font-mono text-xs">{needs[kind].join(", ")}</span>
          </li>
        ))}
    </ul>
  );
}

export function PathList({ paths }: { paths: readonly string[] }) {
  return (
    <ul className="flex max-h-40 select-text flex-col gap-0.5 overflow-y-auto font-mono text-xs">
      {paths.map((path) => (
        <li key={path} className="[overflow-wrap:anywhere]">
          {path}
        </li>
      ))}
    </ul>
  );
}

export function PackedRow({
  path,
  kind,
  name,
  children,
}: {
  path: string;
  kind: Exclude<PackedKind, "picture">;
  name?: string | undefined;
  children?: ReactNode;
}) {
  const { t } = useTranslation("tests");
  return (
    <li className="flex items-center justify-between gap-3 border-hairline border-b px-2.5 py-1.5 last:border-b-0">
      <span className="min-w-0 [overflow-wrap:anywhere]">
        {name && <span className="block font-medium">{name}</span>}
        <span className="block font-mono text-muted text-xs">{path}</span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1 text-soft text-xs">
        {children ?? t(`kind.${kind}`)}
      </span>
    </li>
  );
}

export function PackedList({
  pictures,
  children,
}: {
  pictures: number;
  children: ReactNode;
}) {
  const { t } = useTranslation("tests");
  return (
    <>
      <ul className="max-h-64 shrink-0 select-text overflow-y-auto rounded border border-line">
        {children}
      </ul>
      {pictures > 0 && (
        <p className="text-muted text-xs">
          {t("pictures", { count: pictures })}
        </p>
      )}
    </>
  );
}
