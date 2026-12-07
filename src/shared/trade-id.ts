import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

export type Chamber = "house" | "senate";

/** Erste 16 Hex-Zeichen von SHA-256, als kurzer stabiler Schlüssel. */
export const hash16 = (text: string) => bytesToHex(sha256(utf8ToBytes(text))).slice(0, 16);

/**
 * ID einer PTR-Meldung: Hash ihrer Meldungs-URL. Jeder Adapter liefert die URL in der kanonischen
 * Schreibweise (House `https://disclosures-clerk.house.gov/public_disc/ptr-pdfs/<Jahr>/<DocID>.pdf`,
 * Senate `https://efdsearch.senate.gov/search/view/ptr|paper/<ID>/`), damit „gelesen“ jeden
 * Quellwechsel übersteht.
 */
export function ptrId(link: string): string {
  return hash16(link);
}
