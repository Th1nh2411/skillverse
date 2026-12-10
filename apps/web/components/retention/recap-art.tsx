import type { ReactNode } from "react";
import {
  BackpackArt,
  BookmarkArt,
  CampArt,
  CraftArt,
  FieldNotebookArt,
  JuggleArt,
  SummitArt,
  TrailArt,
} from "@/components/illustrations";
import type { RecapHighlight } from "./recap-copy";

/** Mỗi khóa `highlight` một hình nét tay có sẵn (không vẽ thêm hình mới). */
const ART: Record<RecapHighlight, (p: { size?: number; className?: string }) => ReactNode> = {
  verified: SummitArt,
  steady: TrailArt,
  helpful: BookmarkArt,
  sharer: FieldNotebookArt,
  explorer: BackpackArt,
  progress: CraftArt,
  showed_up: CampArt,
  warmup: JuggleArt,
};

export function HighlightArt({ highlight, size = 200, className = "" }: { highlight: RecapHighlight; size?: number; className?: string }) {
  const A = ART[highlight] ?? JuggleArt;
  return <A size={size} className={className} />;
}
