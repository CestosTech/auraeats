export const WIDTHS: number[];
export const PATH: RegExp;
export const TOKEN: RegExp;
export function originalUrl(path: string, token: string): string;
export function photoUrl(src: string, width: number, options?: { moving?: boolean }): string;
export function photoAttrs(src: string, kind?: "thumb" | "card" | "full", saveData?: boolean): { src: string; srcSet?: string; sizes?: string };
