// What a reader with Write may call on the board, as the page's components take it.
import type { Access } from "@earendil-works/pi-roam/v1/web";
import type { BoardKind } from "./contract.ts";

export type Write = Access<typeof BoardKind.contract, "write">;
