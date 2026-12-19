import { fogCase } from "./fog-solo";
import { snowCase } from "./snow";
import type { Mystery } from "./case-types";

export function mystery(version: string): Mystery {
  return version === "snow-v1" ? snowCase : fogCase;
}
