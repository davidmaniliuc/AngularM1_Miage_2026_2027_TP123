import { MAX_COVER_SIZE, detectImageType } from "./covers";

/*
 * Pochettes PS1 rangées par numéro de série dans xlenore/psx-covers, la
 * source du téléchargeur de DuckStation. Le dépôt n'a pas de licence
 * déclarée : l'image reste dans la bibliothèque de l'utilisateur.
 */
export const REMOTE_COVER_URL = "https://raw.githubusercontent.com/xlenore/psx-covers/main/covers/default";

// GitHub répond vite ; au-delà, on n'attend pas pour ne pas bloquer l'import.
export const REMOTE_COVER_TIMEOUT_MS = 5000;

/** Pourquoi une pochette n'a pas pu être récupérée. */
export type RemoteCoverFailure = "not-found" | "unreachable" | "invalid";

export type RemoteCoverResult = { ok: true; data: Uint8Array } | { ok: false; reason: RemoteCoverFailure };

/**
 * Télécharge la pochette d'un numéro de série. Ne lève jamais d'erreur :
 * 404, réseau coupé, délai dépassé, image trop grosse ou qui n'en est pas
 * une donnent un échec avec sa raison.
 */
export async function fetchRemoteCover(serial: string): Promise<RemoteCoverResult> {
  const url = `${REMOTE_COVER_URL}/${encodeURIComponent(serial)}.jpg`;
  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(REMOTE_COVER_TIMEOUT_MS) });
  } catch (error) {
    console.warn(`[cover] Dépôt de pochettes injoignable pour ${serial}`, error);
    return { ok: false, reason: "unreachable" };
  }

  if (response.status === 404) {
    console.log(`[cover] Aucune pochette en ligne pour ${serial}`);
    return { ok: false, reason: "not-found" };
  }
  if (!response.ok || !response.body) {
    console.warn(`[cover] Dépôt de pochettes : réponse ${response.status} pour ${serial}`);
    return { ok: false, reason: "unreachable" };
  }

  const declared = Number(response.headers.get("Content-Length"));
  if (Number.isFinite(declared) && declared > MAX_COVER_SIZE) {
    console.warn(`[cover] Pochette en ligne trop grosse pour ${serial} : ${declared} octets`);
    await response.body.cancel();
    return { ok: false, reason: "invalid" };
  }

  // L'en-tête peut mentir ou manquer : on compte aussi en lisant.
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for await (const chunk of response.body) {
      size += chunk.byteLength;
      if (size > MAX_COVER_SIZE) {
        console.warn(`[cover] Pochette en ligne trop grosse pour ${serial}`);
        return { ok: false, reason: "invalid" };
      }
      chunks.push(chunk);
    }
  } catch (error) {
    console.warn(`[cover] Téléchargement de la pochette interrompu pour ${serial}`, error);
    return { ok: false, reason: "unreachable" };
  }

  const data = Buffer.concat(chunks);
  if (!detectImageType(data)) {
    console.warn(`[cover] Le fichier en ligne pour ${serial} n'est pas une image`);
    return { ok: false, reason: "invalid" };
  }
  return { ok: true, data: new Uint8Array(data) };
}
