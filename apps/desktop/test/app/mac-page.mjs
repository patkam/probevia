import { execFileSync } from "node:child_process";
import { waitFor } from "./processes.mjs";

const script = `
on run {wanted, press}
  tell application "System Events"
    tell (first process whose bundle identifier is "dev.probevia.desktop")
      set found to false
      repeat with item_ in (entire contents of window 1)
        try
          set texts to {name of item_, description of item_, value of item_}
          if texts contains wanted then
            set found to true
            if press is "press" and role of item_ is "AXButton" then
              click item_
              return "pressed"
            end if
          end if
        end try
      end repeat
      if press is "look" and found then return "found"
      return "missing"
    end tell
  end tell
end run
`;

const listing = `
tell application "System Events"
  tell (first process whose bundle identifier is "dev.probevia.desktop")
    set lines_ to {}
    repeat with item_ in (entire contents of window 1)
      try
        set end of lines_ to (role of item_) & " | " & (name of item_) & " | " & (description of item_)
      end try
    end repeat
    set AppleScript's text item delimiters to linefeed
    return lines_ as text
  end tell
end tell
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
      last = ask(wanted, action);
      return last === answer;
    },
    timeoutMs,
  ).catch((error) => {
    throw new Error(`${error.message}, last answer: ${last}`);
  });
}

export const press = (name) => until(name, "press", "pressed", 90_000);
export const see = (text) => until(text, "look", "found", 90_000);

export function describePage() {
  return execFileSync("osascript", ["-e", listing], { encoding: "utf8" });
}

export function takePicture(path) {
  execFileSync("screencapture", ["-x", path]);
}
