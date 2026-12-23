import type { FlowSummary } from "@probevia/protocol";
import { useTranslation } from "react-i18next";
import { useProjectQuery } from "../../app/engine.js";
import { type Screen, useNavigation } from "../../app/navigation.js";
import { LinkButton } from "../../components/ui/button.js";

function Links({
  label,
  items,
}: {
  label: string;
  items: readonly { file: string; name: string; screen: Screen }[];
}) {
  const { go } = useNavigation();
  return (
    <div className="flex flex-col gap-1">
      <h3 className="text-muted text-xs">{label}</h3>
      <ul aria-label={label} className="flex flex-col gap-0.5">
        {items.map(({ file, name, screen }) => (
          <li key={file}>
            <LinkButton title={file} onClick={() => go(screen)}>
              {name}
            </LinkButton>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function FlowCallers({
  path,
  flow,
}: {
  path: string;
  flow: FlowSummary;
}) {
  const { t } = useTranslation("flows");
  const { data: tests } = useProjectQuery("tests.list", { path });
  const { data: flows } = useProjectQuery("flows.list", { path });
  const nameOfTest = (file: string) =>
    tests?.tests.find((test) => test.file === file)?.name ?? file;
  const nameOfFlow = (file: string) =>
    flows?.find((item) => item.file === file)?.name ?? file;
  return (
    <>
      {flow.tests.length === 0 ? (
        <p className="text-muted text-xs">{t("noTests")}</p>
      ) : (
        <Links
          label={t("tests")}
          items={flow.tests.map((file) => ({
            file,
            name: nameOfTest(file),
            screen: { name: "test", file },
          }))}
        />
      )}
      {flow.callers.length > 0 && (
        <Links
          label={t("callers")}
          items={flow.callers.map((file) => ({
            file,
            name: nameOfFlow(file),
            screen: { name: "reusableSteps", file },
          }))}
        />
      )}
    </>
  );
}
