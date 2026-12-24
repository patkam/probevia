import type { Language } from "@probevia/ui";
import { readPicture } from "../picture-size";

interface ScreenProps {
  language: Language;
  name: string;
  alt: string;
}

export function Screen({ language, name, alt }: ScreenProps) {
  const { src, width, height } = readPicture(
    `/screens/${language}/${name}.webp`,
  );
  return (
    <a href={src} className="mt-3 block max-w-180">
      <img
        src={src}
        width={width}
        height={height}
        alt={alt}
        loading="lazy"
        className="h-auto w-full rounded border border-border"
      />
    </a>
  );
}
