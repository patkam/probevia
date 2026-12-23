import type { ProjectSummary } from "@probevia/protocol";
import { createContext, type ReactNode, useContext, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAppState } from "../../app/app-state.js";
import { useCall } from "../../app/engine.js";
import { ProblemList, useAttempt } from "../../app/failures.js";
import { useNavigation } from "../../app/navigation.js";
import { usePlatform } from "../../app/platform.js";
import { baseName, parentOf } from "../../app/saved-state.js";
import { Button } from "../../components/ui/button.js";
import { Dialog } from "../../components/ui/dialog.js";
import { useCreateProject } from "./create-project-dialog.js";

const OpenProjectContext = createContext<(() => void) | undefined>(undefined);

export function OpenProjectProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation(["projects", "common"]);
  const platform = usePlatform();
  const call = useCall();
  const attempt = useAttempt();
  const create = useCreateProject();
  const { addProject } = useAppState();
  const { go } = useNavigation();
  const [refused, setRefused] = useState<ProjectSummary>();
  const close = () => setRefused(undefined);
  const choose = () =>
    void attempt(async () => {
      const path = await platform.pickFolder(t("openExisting"));
      if (path === undefined) return;
      const summary = await call("project.summary", { path });
      if (summary.state !== "ready") {
        setRefused(summary);
        return;
      }
      close();
      addProject({ path, name: summary.name ?? baseName(path) });
      go({ name: "tests" });
    });
  return (
    <OpenProjectContext value={choose}>
      {children}
      {refused && refused.state !== "ready" && (
        <Dialog
          title={t(`state.${refused.state}`)}
          onClose={close}
          footer={
            <>
              <Button onClick={close}>{t("common:cancel")}</Button>
              {refused.state === "noConfig" && (
                <Button
                  onClick={() => {
                    close();
                    create({
                      name: baseName(refused.path),
                      location: parentOf(refused.path),
                    });
                  }}
                >
                  {t("createHere")}
                </Button>
              )}
              <Button look="primary" onClick={choose}>
                {t("chooseAnother")}
              </Button>
            </>
          }
        >
          <p className="font-mono text-xs [overflow-wrap:anywhere]">
            {refused.path}
          </p>
          <p>{t(`stateHelp.${refused.state}`)}</p>
          {refused.problems.length > 0 && (
            <ProblemList problems={refused.problems} />
          )}
        </Dialog>
      )}
    </OpenProjectContext>
  );
}

export function useOpenProject(): () => void {
  const open = useContext(OpenProjectContext);
  if (!open) throw new Error("no open project provider");
  return open;
}
