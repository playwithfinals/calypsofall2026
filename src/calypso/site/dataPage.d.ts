/** Wires up the data page and returns a cleanup function. */
export function bootDataPage(): () => void;
export function arrange<
  T extends { wmo: number; time: string; surfaceTempC: number; dac: string | null },
>(floats: T[], sort: { key: string; down: boolean }, query?: string): T[];
