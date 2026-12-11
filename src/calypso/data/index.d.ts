export function loadArgoFloats(): unknown[];
export function snapshotDate(): Date;
export function getDatasetMeta(): {
  source: string;
  generatedAt: string | null;
  sha256: string | null;
  floatCount: number;
};
export function applyLiveFloats(floats: unknown[], snapshot: unknown[], updated: unknown[], asOf?: string | null): void;
export function utcTime(t: string): string;
