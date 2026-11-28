/**
 * Local file for media this device just uploaded, keyed by its server ref (media_url).
 * The optimistic bubble shows the local file; when the server copy arrives the message swaps to
 * the remote URL — which isn't loaded yet, so the bubble flashed white. Keeping the local file for
 * the session means the picture never changes hands. Memory only: after a restart the remote copy
 * is cached anyway, and picker/camera temp files may be gone.
 */
const localByRemote = new Map<string, string>();

export function rememberLocalMedia(remoteUrl: string | null | undefined, localUri: string | null | undefined): void {
  if (!remoteUrl || !localUri) return;
  localByRemote.set(remoteUrl, localUri);
}

export function localMediaFor(remoteUrl: string | null | undefined): string | null {
  return remoteUrl ? localByRemote.get(remoteUrl) ?? null : null;
}
