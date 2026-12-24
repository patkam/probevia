"use client";

import {
  SideBar,
  StepRow,
  type StepState,
  TitleBar,
} from "@probevia/ui/AppWindow";
import { appText } from "@probevia/ui/lib/app-text";
import type { Locale } from "@probevia/ui/lib/locale";
import { useCallback, useEffect, useRef, useState } from "react";

type Phase = "recording" | "running" | "done";

type Frame = { phase: Phase; shown: number; states: StepState[] };

export function demoFrames(count: number): { at: number; frame: Frame }[] {
  const frames: { at: number; frame: Frame }[] = [];
  const blank = (): StepState[] => Array(count).fill("");
  let at = 500;
  for (let shown = 1; shown <= count; shown++) {
    const states = blank();
    states[shown - 1] = "new";
    frames.push({ at, frame: { phase: "recording", shown, states } });
    at += 750;
  }
  at += 500;
  frames.push({
    at,
    frame: { phase: "running", shown: count, states: blank() },
  });
  const states = blank();
  for (let index = 0; index < count; index++) {
    at += 450;
    const now = [...states];
    now[index] = "now";
    frames.push({
      at: at - 300,
      frame: { phase: "running", shown: count, states: now },
    });
    states[index] = "ok";
    frames.push({
      at,
      frame: { phase: "running", shown: count, states: [...states] },
    });
  }
  at += 300;
  frames.push({
    at,
    frame: { phase: "done", shown: count, states: Array(count).fill("ok") },
  });
  return frames;
}

function finalFrame(count: number): Frame {
  return { phase: "done", shown: count, states: Array(count).fill("ok") };
}

function prefersReducedMotion(): boolean {
  return (
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false
  );
}

export function HeroDemo({ locale }: { locale: Locale }) {
  const text = appText[locale];
  const count = text.steps.length;
  const [frame, setFrame] = useState<Frame>(() => finalFrame(count));
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const play = useCallback(() => {
    for (const timer of timers.current) clearTimeout(timer);
    timers.current = [];
    if (prefersReducedMotion()) {
      setFrame(finalFrame(count));
      return;
    }
    setFrame({ phase: "recording", shown: 0, states: [] });
    for (const { at, frame: next } of demoFrames(count)) {
      timers.current.push(setTimeout(() => setFrame(next), at));
    }
  }, [count]);

  useEffect(() => {
    play();
    return () => {
      for (const timer of timers.current) clearTimeout(timer);
    };
  }, [play]);

  const chip =
    frame.phase === "recording"
      ? { kind: "rec", label: text.recording }
      : frame.phase === "running"
        ? { kind: "run", label: text.running }
        : { kind: "ok", label: text.passed };

  return (
    <div className="win">
      <TitleBar />
      <div className="wb">
        <SideBar text={text} on="Tests" />
        <div className="main">
          <div className="mh">
            <h4>{text.test}</h4>
            <span className={`chip ${chip.kind}`}>
              <span className="dot" />
              {chip.label}
            </span>
          </div>
          <div className="steps" aria-live="polite">
            {text.steps.slice(0, frame.shown).map((step, index) => (
              <StepRow
                key={step[0]}
                step={step}
                index={index}
                state={frame.states[index]}
              />
            ))}
          </div>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 8,
            }}
          >
            <span
              className="v"
              style={{ fontSize: 12.5, color: "var(--pass)" }}
            >
              {frame.phase === "done" ? text.done : ""}
            </span>
            <button className="replay" type="button" onClick={play}>
              {text.replay}
            </button>
          </div>
        </div>
      </div>
      <div className="sb">
        <span>
          {frame.phase === "recording" ? text.recordingFrom : text.browser}
        </span>
        <span>tests/search.probe.yaml</span>
      </div>
    </div>
  );
}
