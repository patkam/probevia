"use client";

import { useEffect } from "react";
import {
  chooseLanguage,
  isLanguage,
  languageParam,
  readSavedLanguage,
  saveLanguage,
} from "./language";

export function LanguageFromLink() {
  useEffect(() => {
    const url = new URL(location.href);
    const language = url.searchParams.get(languageParam);
    if (!isLanguage(language)) return;
    saveLanguage(language);
    url.searchParams.delete(languageParam);
    history.replaceState(history.state, "", url);
  }, []);
  return null;
}

export function LanguageRedirect({
  open = (path: string) => location.replace(path),
}: {
  open?: (path: string) => void;
}) {
  useEffect(() => {
    const language = chooseLanguage(readSavedLanguage(), navigator.languages);
    open(`/${language}`);
  }, [open]);
  return null;
}
