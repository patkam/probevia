import { readFileSync } from "node:fs";
import { join } from "node:path";

export interface Picture {
  src: string;
  width: number;
  height: number;
}

export function readPicture(src: string): Picture {
  const bytes = readFileSync(join(process.cwd(), "public", src));
  if (bytes.toString("latin1", 12, 16) !== "VP8 ") {
    throw new Error(`${src} ต้องเป็น WebP แบบ lossy`);
  }
  return {
    src,
    width: bytes.readUInt16LE(26) & 0x3fff,
    height: bytes.readUInt16LE(28) & 0x3fff,
  };
}
