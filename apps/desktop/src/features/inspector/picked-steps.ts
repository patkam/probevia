import type { PickedElement } from "@probevia/protocol";
import { type Locator, type Step, withNamedFallback } from "@probevia/schema";
import { textCheckLocator } from "./locator-text.js";

type Target = Pick<PickedElement, "thumbnail"> & { locator: Locator };

const withPicture = (step: Step, { thumbnail }: Target): Step =>
  thumbnail === undefined ? step : { ...step, thumbnail };

export const clickStep = (target: Target): Step =>
  withPicture({ click: target.locator }, target);

export const visibleStep = (target: Target): Step =>
  withPicture(
    { expect: { ...withNamedFallback(target.locator), visible: true } },
    target,
  );

export function textStep(target: Target, text: string): Step | undefined {
  const locator = textCheckLocator(target.locator);
  return locator && withPicture({ expect: { ...locator, text } }, target);
}

export const valueStep = (target: Target, value: string): Step =>
  withPicture({ expect: { ...target.locator, value } }, target);
