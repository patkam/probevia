import { type ExportedMedia, harFileName } from "@probevia/core/file-names";
import {
  type Har,
  type NetworkReport,
  networkScriptGlobal,
  type StepReport,
  type TestReport,
} from "@probevia/schema";
import { Download } from "lucide-react";
import {
  type ComponentType,
  createContext,
  type ReactNode,
  useContext,
} from "react";
import { toRelativeUrl } from "./format.js";
import { loadScript } from "./load-script.js";
import { saveHar, saveMedia } from "./save-file.js";

export interface DownloadButtonProps {
  test: TestReport;
  media: ExportedMedia;
  name: string;
  label: string;
}

export interface ReportSource {
  urlOf(path: string): string;
  openFile?(path: string): void;
  loadHar(network: NetworkReport): Promise<Har | undefined>;
  saveHar(har: Har, test: TestReport): void;
  stepText(step: StepReport): ReactNode;
  DownloadButton: ComponentType<DownloadButtonProps>;
  mediaActions?(test: TestReport): ReactNode;
}

function DownloadLink({ test, media, name, label }: DownloadButtonProps) {
  const path = media.kind === "picture" ? media.path : test.video?.path;
  if (path === undefined) return null;
  return (
    <a
      href={toRelativeUrl(path)}
      download={name}
      onClick={(event) => {
        event.preventDefault();
        void saveMedia(path, name);
      }}
      className="inline-flex items-center gap-1.5 rounded border border-line bg-surface px-2 py-1 text-xs whitespace-nowrap hover:bg-canvas"
    >
      <Download size={14} aria-hidden />
      {label}
    </a>
  );
}

const reportFile: ReportSource = {
  urlOf: toRelativeUrl,
  loadHar: ({ script }) => loadScript<Har>(networkScriptGlobal, script),
  saveHar: (har, test) => saveHar(har, harFileName(test)),
  stepText: ({ description }) => description,
  DownloadButton: DownloadLink,
};

export const ReportSourceContext = createContext(reportFile);

export function useReportSource(): ReportSource {
  return useContext(ReportSourceContext);
}

export function FileLink({
  path,
  className,
  children,
}: {
  path: string;
  className: string;
  children: ReactNode;
}) {
  const { urlOf, openFile } = useReportSource();
  return (
    <a
      href={urlOf(path)}
      onClick={(event) => {
        if (!openFile) return;
        event.preventDefault();
        openFile(path);
      }}
      className={className}
    >
      {children}
    </a>
  );
}
