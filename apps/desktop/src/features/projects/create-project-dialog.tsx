import { EngineError, type ProjectSummary } from "@probevia/protocol";
import { type Browser, browserSchema } from "@probevia/schema";
import { Plus, X } from "lucide-react";
import {
  createContext,
  type ReactNode,
  useContext,
  useId,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { useAppState } from "../../app/app-state.js";
import { useCall, useRefreshProject } from "../../app/engine.js";
import { FailureText } from "../../app/failures.js";
import { useNavigation } from "../../app/navigation.js";
import { usePlatform } from "../../app/platform.js";
import { Button } from "../../components/ui/button.js";
import { Notice } from "../../components/ui/card.js";
import { classNames } from "../../components/ui/class-names.js";
import { Dialog } from "../../components/ui/dialog.js";
import { FieldProblem, Input } from "../../components/ui/input.js";
import { Select } from "../../components/ui/select.js";
import { useChecks } from "./checks.js";

interface Prefilled {
  name: string;
  location: string;
}

interface EnvironmentDraft {
  id: number;
  name: string;
  url: string;
}

type CreateProject = (prefilled?: Prefilled) => void;

const stepNames = ["name", "location", "site", "environments"] as const;
const CreateProjectContext = createContext<CreateProject | undefined>(
  undefined,
);

export function CreateProjectProvider({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState<{ prefilled?: Prefilled }>();
  const [created, setCreated] = useState<ProjectSummary>();
  const create: CreateProject = (prefilled) =>
    setDraft(prefilled ? { prefilled } : {});
  return (
    <CreateProjectContext value={create}>
      {children}
      {draft && (
        <CreateProjectDialog
          {...draft}
          onClose={() => setDraft(undefined)}
          onCreated={(summary) => {
            setDraft(undefined);
            setCreated(summary);
          }}
        />
      )}
      {created && (
        <CreatedDialog
          project={created}
          onClose={() => setCreated(undefined)}
        />
      )}
    </CreateProjectContext>
  );
}

export function useCreateProject(): CreateProject {
  const create = useContext(CreateProjectContext);
  if (!create) throw new Error("no create project provider");
  return create;
}

function CreatedDialog({
  project,
  onClose,
}: {
  project: ProjectSummary;
  onClose(): void;
}) {
  const { t } = useTranslation("projects");
  const { go } = useNavigation();
  const leave = (name: "tests" | "recorder") => {
    onClose();
    go({ name });
  };
  return (
    <Dialog
      title={t("created", { name: project.name })}
      onClose={() => leave("tests")}
      footer={
        <>
          <Button onClick={() => leave("tests")}>{t("seeTests")}</Button>
          <Button look="primary" onClick={() => leave("recorder")}>
            {t("recordFirst")}
          </Button>
        </>
      }
    >
      <p className="[overflow-wrap:anywhere]">
        {t("createdHelp", { path: project.path })}
      </p>
    </Dialog>
  );
}

function Field({
  label,
  htmlFor,
  help,
  problem,
  children,
}: {
  label: string;
  htmlFor?: string;
  help?: ReactNode;
  problem?: string | false | undefined;
  children: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[130px_minmax(0,1fr)] items-start gap-3">
      <label htmlFor={htmlFor} className="pt-1 text-soft">
        {label}
      </label>
      <div className="flex min-w-0 flex-col gap-1">
        {children}
        {problem ? (
          <FieldProblem>{problem}</FieldProblem>
        ) : (
          help && (
            <span className="text-muted text-xs [overflow-wrap:anywhere]">
              {help}
            </span>
          )
        )}
      </div>
    </div>
  );
}

function StepHeader({ step }: { step: number }) {
  const { t } = useTranslation("projects");
  return (
    <ol
      aria-label={t("stepOf", { step: step + 1, total: stepNames.length })}
      className="flex gap-1.5 pb-1"
    >
      {stepNames.map((name, index) => (
        <li
          key={name}
          aria-current={index === step ? "step" : undefined}
          className={classNames(
            "flex-1 border-t-2 pt-1 text-xs",
            index <= step ? "border-accent text-ink" : "border-line text-muted",
            index === step && "font-semibold",
          )}
        >
          {`${index + 1}. ${t(`steps.${name}`)}`}
        </li>
      ))}
    </ol>
  );
}

function CreateProjectDialog({
  prefilled,
  onClose,
  onCreated,
}: {
  prefilled?: Prefilled;
  onClose(): void;
  onCreated(project: ProjectSummary): void;
}) {
  const { t } = useTranslation(["projects", "common", "errors"]);
  const platform = usePlatform();
  const call = useCall();
  const refresh = useRefreshProject();
  const checks = useChecks();
  const { addProject } = useAppState();
  const id = useId();
  const [step, setStep] = useState(0);
  const [tried, setTried] = useState(false);
  const [name, setName] = useState(prefilled?.name ?? "");
  const [location, setLocation] = useState(prefilled?.location ?? "");
  const [url, setUrl] = useState("");
  const [browser, setBrowser] = useState<Browser>("chromium");
  const [environments, setEnvironments] = useState<EnvironmentDraft[]>([]);
  const [failure, setFailure] = useState<unknown>();
  const [working, setWorking] = useState(false);

  const separator = location.includes("\\") ? "\\" : "/";
  const target = `${location.replace(/[\\/]+$/, "")}${separator}${name.trim()}`;
  const environmentProblems = environments.map((draft, index) => ({
    name: checks.newName(
      draft.name,
      environments.slice(0, index).map((other) => other.name.trim()),
    ),
    url: checks.url(draft.url),
  }));
  const problems = [
    checks.required(name),
    location === "" ? t("noFolder") : undefined,
    checks.url(url),
    environmentProblems.find((item) => item.name ?? item.url)?.url ??
      environmentProblems.find((item) => item.name)?.name,
  ];
  const problem = problems[step];
  const shown = tried ? problem : undefined;

  const move = (next: number) => {
    setTried(false);
    setFailure(undefined);
    if (next === 3 && environments.length === 0) {
      setEnvironments([
        { id: 1, name: "dev", url: url.trim() },
        { id: 2, name: "staging", url: url.trim() },
      ]);
    }
    setStep(next);
  };
  const changeEnvironment = (change: EnvironmentDraft) =>
    setEnvironments(
      environments.map((draft) => (draft.id === change.id ? change : draft)),
    );
  const create = async () => {
    setWorking(true);
    try {
      const project = await call("project.create", {
        name: name.trim(),
        location,
        url: url.trim(),
        browser,
        environments: Object.fromEntries(
          environments.map((draft) => [draft.name.trim(), draft.url.trim()]),
        ),
      });
      addProject({ path: project.path, name: project.name ?? name.trim() });
      await refresh(project.path);
      onCreated(project);
    } catch (error) {
      setFailure(error);
      setWorking(false);
    }
  };
  const next = () => {
    if (problem !== undefined) setTried(true);
    else if (step < stepNames.length - 1) move(step + 1);
    else void create();
  };

  return (
    <Dialog
      title={t("create")}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t("common:cancel")}</Button>
          <span className="flex-1" />
          {step > 0 && (
            <Button onClick={() => move(step - 1)}>{t("common:back")}</Button>
          )}
          <Button look="primary" disabled={working} onClick={next}>
            {step < stepNames.length - 1 ? t("common:next") : t("createButton")}
          </Button>
        </>
      }
    >
      <StepHeader step={step} />
      <form
        className="flex flex-col gap-2.5"
        onSubmit={(event) => {
          event.preventDefault();
          next();
        }}
      >
        {step === 0 && (
          <Field
            label={t("name")}
            htmlFor={`${id}-name`}
            help={t("nameHelp")}
            problem={shown}
          >
            <Input
              id={`${id}-name`}
              autoFocus
              value={name}
              placeholder={t("namePlaceholder")}
              aria-invalid={shown !== undefined}
              onChange={({ target: input }) => setName(input.value)}
            />
          </Field>
        )}
        {step === 1 && (
          <Field
            label={t("folder")}
            help={location !== "" && t("locationHelp", { path: target })}
            problem={shown}
          >
            <div className="flex min-w-0 items-center gap-1.5">
              <span
                title={location}
                className="min-w-0 flex-1 truncate font-mono text-soft"
              >
                {location || t("noFolder")}
              </span>
              <Button
                size="small"
                onClick={async () => {
                  const chosen = await platform.pickFolder(t("folderDialog"));
                  if (chosen !== undefined) setLocation(chosen);
                }}
              >
                {t("chooseFolder")}
              </Button>
            </div>
          </Field>
        )}
        {step === 2 && (
          <>
            <Field label={t("url")} htmlFor={`${id}-url`} problem={shown}>
              <Input
                id={`${id}-url`}
                autoFocus
                className="font-mono"
                value={url}
                placeholder="https://shop.example.com"
                aria-invalid={shown !== undefined}
                onChange={({ target: input }) => setUrl(input.value)}
              />
            </Field>
            <Field label={t("browser")}>
              <Select
                label={t("browser")}
                value={browser}
                options={browserSchema.options.map((value) => ({
                  value,
                  label: t(`common:browser.${value}`),
                }))}
                onChange={(value) => setBrowser(value)}
                className="w-[200px]"
              />
            </Field>
          </>
        )}
        {step === 3 && (
          <>
            <p className="text-muted text-xs">{t("environmentsHelp")}</p>
            {environments.map((draft, index) => (
              <EnvironmentFields
                key={draft.id}
                draft={draft}
                problems={tried ? environmentProblems[index] : undefined}
                onChange={changeEnvironment}
                onRemove={() =>
                  setEnvironments(
                    environments.filter((other) => other.id !== draft.id),
                  )
                }
              />
            ))}
            <Button
              size="small"
              className="self-start"
              onClick={() =>
                setEnvironments([
                  ...environments,
                  {
                    id: Math.max(0, ...environments.map((item) => item.id)) + 1,
                    name: "",
                    url: url.trim(),
                  },
                ])
              }
            >
              <Plus size={14} aria-hidden />
              {t("addEnvironment")}
            </Button>
          </>
        )}
        <button type="submit" hidden tabIndex={-1} />
      </form>
      {failure !== undefined && (
        <Notice tone="failed" title={t("errors:title")}>
          {failure instanceof EngineError &&
          failure.reason === "projectExists" ? (
            t("exists", { path: failure.message })
          ) : (
            <FailureText error={failure} />
          )}
        </Notice>
      )}
    </Dialog>
  );
}

function EnvironmentFields({
  draft,
  problems,
  onChange,
  onRemove,
}: {
  draft: EnvironmentDraft;
  problems: { name: string | undefined; url: string | undefined } | undefined;
  onChange(draft: EnvironmentDraft): void;
  onRemove(): void;
}) {
  const { t } = useTranslation(["projects", "common"]);
  const problem = problems?.name ?? problems?.url;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1.5">
        <Input
          aria-label={t("environmentName")}
          placeholder={t("environmentName")}
          className="max-w-[150px]"
          value={draft.name}
          aria-invalid={problems?.name !== undefined}
          onChange={({ target }) => onChange({ ...draft, name: target.value })}
        />
        <Input
          aria-label={t("environmentUrl", { name: draft.name })}
          className="font-mono"
          value={draft.url}
          aria-invalid={problems?.url !== undefined}
          onChange={({ target }) => onChange({ ...draft, url: target.value })}
        />
        <Button
          size="small"
          look="quiet"
          aria-label={t("common:removeItem", { name: draft.name })}
          onClick={onRemove}
        >
          <X size={14} aria-hidden />
        </Button>
      </div>
      {problem !== undefined && <FieldProblem>{problem}</FieldProblem>}
    </div>
  );
}
