import { useProjectQuery } from "../../app/engine.js";

export function Thumbnail({
  path,
  file,
  label,
}: {
  path: string;
  file: string;
  label: string;
}) {
  const { data } = useProjectQuery("thumbnail.read", { path, file });
  if (!data?.image) return null;
  return (
    <img
      src={data.image}
      alt={label}
      className="max-h-12 max-w-[120px] shrink-0 rounded-[3px] border border-line bg-white object-contain"
    />
  );
}
