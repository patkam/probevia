import { execFileSync } from "node:child_process";
import { waitFor } from "./processes.mjs";

const textsOf = `
on textsOf(item_)
  set texts to {}
  tell application "System Events"
    try
      set end of texts to (name of item_) as text
    end try
    try
      set end of texts to (description of item_) as text
    end try
    try
      set end of texts to (value of item_) as text
    end try
  end tell
  return texts
end textsOf

on itemsOnPage()
  tell application "System Events"
    tell (first process whose bundle identifier is "dev.probevia.desktop")
      return entire contents of window 1
    end tell
  end tell
end itemsOnPage

on roleOf(item_)
  tell application "System Events" to return (role of item_) as text
end roleOf
`;

const script = `
${textsOf}
on run {action, wanted}
  repeat with item_ in itemsOnPage()
    if textsOf(item_) contains wanted then
      if action is "look" then return "found"
      if roleOf(item_) is "AXButton" then
        tell application "System Events" to click item_
        return "pressed"
      end if
    end if
  end repeat
  return "missing"
end run
`;

const listing = `
${textsOf}
set lines_ to {}
repeat with item_ in itemsOnPage()
  set AppleScript's text item delimiters to " | "
  set end of lines_ to roleOf(item_) & ": " & (textsOf(item_) as text)
end repeat
set AppleScript's text item delimiters to linefeed
return lines_ as text
`;

function ask(...args) {
  try {
    return execFileSync("osascript", ["-e", script, ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 60_000,
    }).trim();
  } catch (error) {
    return `failed: ${error.stderr || error.message}`;
  }
}

async function until(wanted, action, answer, timeoutMs) {
  let last = "";
  await waitFor(
    `${action} "${wanted}"`,
    () => {
      last = ask(action, wanted);
      return last === answer;
    },
    timeoutMs,
  ).catch((error) => {
    throw new Error(`${error.message}, last answer: ${last}`);
  });
}

export const press = (name) => until(name, "press", "pressed", 90_000);
export const see = (text) => until(text, "look", "found", 90_000);

const inFront = `
tell application "System Events"
  return frontmost of first process whose bundle identifier is "dev.probevia.desktop"
end tell
`;

const dockIcons = `
tell application "System Events" to tell process "Dock"
  return count of (UI elements of list 1 whose name is "Probevia")
end tell
`;

const run = (source) =>
  execFileSync("osascript", ["-e", source], { encoding: "utf8" }).trim();

export async function checkInFront() {
  await waitFor("the app in front", () => run(inFront) === "true", 30_000);
  const icons = run(dockIcons);
  if (icons !== "1") throw new Error(`the Dock shows the app ${icons} times`);
}

export function describePage() {
  try {
    return run(listing);
  } catch (error) {
    return `there is no page: ${error.stderr || error.message}`;
  }
}

export function takePicture(path) {
  execFileSync("screencapture", ["-x", path]);
}
