import {
  ChartColumn,
  CircleDot,
  Database,
  LayoutDashboard,
  List,
  ListRestart,
  Settings,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { classNames } from "../components/ui/class-names.js";
import { ProjectMenu } from "../features/projects/project-menu.js";
import { UpdateButton } from "../features/updates/update-notice.js";
import { useAppState } from "./app-state.js";
import { Logo } from "./logo.js";
import { type Screen, useNavigation } from "./navigation.js";
import { ThemeToggle } from "./theme-toggle.js";

const links = [
  { name: "dashboard", icon: LayoutDashboard, screens: ["dashboard"] },
  { name: "tests", icon: List, screens: ["tests", "test"] },
  { name: "reusableSteps", icon: ListRestart, screens: ["reusableSteps"] },
  { name: "pools", icon: Database, screens: ["pools"] },
  { name: "recorder", icon: CircleDot, screens: ["recorder"] },
  { name: "runs", icon: ChartColumn, screens: ["runs", "run", "result"] },
  { name: "settings", icon: Settings, screens: ["settings"] },
] as const satisfies readonly {
  name: Screen["name"];
  icon: unknown;
  screens: readonly Screen["name"][];
}[];

export function Sidebar() {
  const { t } = useTranslation("layout");
  const { screen, go } = useNavigation();
  const { current } = useAppState();
  return (
    <nav
      aria-label={t("mainMenu")}
      className="flex w-[200px] shrink-0 flex-col gap-3 overflow-y-auto border-edge border-r bg-sidebar px-2 py-3"
    >
      <div className="flex items-center gap-2.5 px-2 font-semibold">
        <Logo />
        <span translate="no">{"Probevia"}</span>
        <ThemeToggle />
      </div>
      <ProjectMenu />
      <div className="flex flex-col gap-px">
        <div className="px-2 pt-1 pb-0.5 text-[11px] text-muted">
          {t("general")}
        </div>
        {links.map(({ name, icon: Icon, screens }) => {
          const active = screens.some((item) => item === screen.name);
          return (
            <button
              key={name}
              type="button"
              disabled={!current && name !== "settings"}
              aria-current={active ? "page" : undefined}
              onClick={() => go({ name })}
              className={classNames(
                "flex min-h-7 w-full items-center gap-2 rounded px-2 text-left disabled:opacity-45",
                active
                  ? "bg-selected font-semibold"
                  : "text-soft enabled:hover:bg-hover-strong",
              )}
            >
              <Icon size={16} strokeWidth={1.8} aria-hidden />
              {t(name)}
            </button>
          );
        })}
      </div>
      <UpdateButton className="mt-auto justify-center" />
    </nav>
  );
}
