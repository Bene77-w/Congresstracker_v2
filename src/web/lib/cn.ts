import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

/** Verbindet Tailwind-Klassen und löst Konflikte auf (shadcn/ui-Konvention). */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
