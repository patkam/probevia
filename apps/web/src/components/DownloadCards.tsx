"use client";

import type { Locale } from "@probevia/ui/lib/locale";
import type { Messages } from "../messages";
import type { Os } from "../os";
import type { Download, Downloads } from "../releases";
import { formatSize } from "../releases";
import { useOs } from "./OsName";

export function WindowsIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
      <path
        fill="currentColor"
        d="M1 3.5l8-1.1v7.7H1zm9-1.2L21 1v9.1H10zM1 11h8v7.7l-8-1.1zm9 0h11V21l-11-1.5z"
      />
    </svg>
  );
}

export function MacIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
      <rect
        x="2"
        y="3"
        width="18"
        height="12"
        rx="1.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <path
        d="M7 19h8M11 15v4"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

type CardProps = {
  os: Os;
  mine: boolean;
  files: Download[];
  text: Messages["download"];
  locale: Locale;
};

function OsCard({ os, mine, files, text, locale }: CardProps) {
  const needs = os === "win" ? text.windowsNeeds : text.macosNeeds;
  return (
    <div className={mine ? "os me" : "os"} data-os={os}>
      <h3>
        {os === "win" ? <WindowsIcon /> : <MacIcon />}
        {os === "win" ? text.windows : text.macos}
      </h3>
      {mine ? <span className="mebadge">{text.matches}</span> : null}
      <ul>
        {needs.map((need) => (
          <li key={need}>{need}</li>
        ))}
      </ul>
      <div className="files">
        {files.length === 0 ? (
          <p className="small">{text.notYet}</p>
        ) : (
          files.map(({ kind, asset }, index) => (
            <div className="file" key={kind}>
              <span>
                {text.files[kind]}
                <small>
                  {text.arch[kind]}, {formatSize(asset.size, locale)}
                </small>
                {asset.sha256 ? (
                  <span className="sha mono">SHA-256 {asset.sha256}</span>
                ) : null}
              </span>
              <a
                className={index === 0 ? "btn pri" : "btn sec"}
                href={asset.url}
              >
                {text.get}
              </a>
            </div>
          ))
        )}
      </div>
      {os === "mac" ? <p className="small">{text.macNote}</p> : null}
    </div>
  );
}

export function DownloadCards({
  downloads,
  text,
  locale,
}: {
  downloads: Downloads;
  text: Messages["download"];
  locale: Locale;
}) {
  const mine = useOs();
  const order: Os[] = mine === "mac" ? ["mac", "win"] : ["win", "mac"];
  return (
    <div className="dl">
      {order.map((os) => (
        <OsCard
          key={os}
          os={os}
          mine={os === mine}
          files={downloads[os]}
          text={text}
          locale={locale}
        />
      ))}
    </div>
  );
}
