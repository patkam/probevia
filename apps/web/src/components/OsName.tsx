"use client";

import { useEffect, useState } from "react";
import { detectOs, type Os, osName } from "../os";

export function useOs(): Os {
  const [os, setOs] = useState<Os>("win");
  useEffect(() => setOs(detectOs(navigator)), []);
  return os;
}

export function OsName() {
  return <>{osName[useOs()]}</>;
}
