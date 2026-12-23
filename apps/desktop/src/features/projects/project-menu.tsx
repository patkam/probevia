import { useQueries } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useAppState } from "../../app/app-state.js";
import { useProjectQueryOptions } from "../../app/engine.js";
import { useNavigation } from "../../app/navigation.js";
import { Menu, MenuItem, MenuLine } from "../../components/ui/menu.js";
import { useCreateProject } from "./create-project-dialog.js";
import { useOpenProject } from "./open-project.js";

export function useProjectSummaries() {
  const { saved } = useAppState();
  const queryOf = useProjectQueryOptions();
  const answers = useQueries({
    queries: saved.projects.map(({ path }) =>
      queryOf("project.summary", { path }),
    ),
  });
  return saved.projects.map((project, index) => ({
    ...project,
    summary: answers[index]?.data,
  }));
}

export function ProjectMenu() {
  const { t } = useTranslation(["projects", "common"]);
  const { current, openProject } = useAppState();
  const { screen, go } = useNavigation();
  const create = useCreateProject();
  const openExisting = useOpenProject();
  const projects = useProjectSummaries();
  const leaves = screen.name === "projects" || screen.name === "test";
  return (
    <Menu
      trigger={
        <button
          type="button"
          aria-label={`${t("switch")}: ${current?.name ?? t("none")}`}
          className="w-full rounded border border-control bg-white px-2 py-1.5 text-left hover:bg-[#f0f1f3]"
        >
          <span className="block text-[11px] text-muted">{t("project")}</span>
          <span className="flex items-center justify-between gap-1">
            <span className="truncate">{current?.name ?? t("none")}</span>
            <ChevronDown size={14} aria-hidden className="shrink-0" />
          </span>
        </button>
      }
    >
      {projects.map(({ path, name, summary }) => (
        <MenuItem
          key={path}
          onClick={() => {
            openProject(path);
            if (leaves) go({ name: "tests" });
          }}
        >
          <span
            className={
              path === current?.path
                ? "max-w-[220px] flex-1 truncate font-semibold"
                : "max-w-[220px] flex-1 truncate"
            }
          >
            {name}
          </span>
          <span className="text-[11px] text-muted">
            {summary?.browser && t(`common:browser.${summary.browser}`)}
            {summary &&
              summary.state !== "ready" &&
              t(`state.${summary.state}`)}
          </span>
        </MenuItem>
      ))}
      {projects.length > 0 && <MenuLine />}
      <MenuItem onClick={() => create()}>{t("createMenu")}</MenuItem>
      <MenuItem onClick={openExisting}>{t("openMenu")}</MenuItem>
      {current && (
        <MenuItem onClick={() => go({ name: "projects" })}>
          {t("manageMenu")}
        </MenuItem>
      )}
    </Menu>
  );
}
