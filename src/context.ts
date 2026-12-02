import { createContext } from "react";
import type { GameObjective, Trader } from "./types";

export interface DataCtx {
  files: Record<string, string>;
  traders: Trader[];
  /** item name -> icon file name (ammo, provisions, medical) */
  nameIcon: Record<string, string>;
  /** wiki quest id -> the game's objective list */
  game: Record<string, GameObjective[]>;
}

export const DataContext = createContext<DataCtx>({ files: {}, traders: [], nameIcon: {}, game: {} });
