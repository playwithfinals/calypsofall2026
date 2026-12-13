import type { Drawing } from "./charts.js";

export type Block =
  | { mark: string }
  | { heading: string; size: number }
  | { text: string }
  | { facts: [string, string][] }
  | { drawings: Drawing[] }
  | { page: true };
export function toPdf(report: { title: string; foot: string; blocks: Block[] }): Uint8Array;
