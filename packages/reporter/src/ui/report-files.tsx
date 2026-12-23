import type {
  Har,
  NetworkReport,
  StepReport,
  TestReport,
} from "@probevia/schema";
import { createContext, type ReactNode, useContext } from "react";
import { toRelativeUrl } from "./format.js";
import { loadHarScript } from "./load-har-script.js";
import { harFileName, saveHar } from "./save-har.js";

export interface ReportSource {
  urlOf(path: string): string;
  openFile?(path: string): void;
  loadHar(network: NetworkReport): Promise<Har | undefined>;
  saveHar(har: Har, test: TestReport): void;
  stepText(step: StepReport): ReactNode;
}

const reportFile: ReportSource = {
  urlOf: toRelativeUrl,
  loadHar: ({ script }) => loadHarScript(script),
  saveHar: (har, test) => saveHar(har, harFileName(test)),
  stepText: ({ description }) => description,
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
