import type { CompanionSpecies } from "@skillverse/validation";
import type { SpeciesArt } from "./kit";
import { tacKe } from "./tac-ke";
import { cuMeo } from "./cu-meo";
import { soc } from "./soc";
import { rua } from "./rua";
import { chon } from "./chon";
import { ech } from "./ech";

/** Mỗi loài một file. Đổi tranh = sửa đúng file đó (xem README.md). */
export const SPECIES_ART: Record<CompanionSpecies, SpeciesArt> = {
  tac_ke: tacKe,
  cu_meo: cuMeo,
  soc,
  rua,
  chon,
  ech,
};
