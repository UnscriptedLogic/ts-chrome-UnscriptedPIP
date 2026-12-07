export const defaultAudioExceptions = ["chess.com", "lichess.org", "krillion.io", "itch.io"];

export function websiteHostname(input: string): string | undefined {
  const value = input.trim();
  if (!value) return;
  try {
    const url = new URL(value.includes("://") ? value : `https://${value}`);
    const hostname = url.hostname.replace(/\.$/, "");
    if (
      (url.protocol === "http:" || url.protocol === "https:") &&
      hostname.includes(".") &&
      !url.username &&
      !url.password
    )
      return hostname;
  } catch {
    // An invalid entry has no matching hostname.
  }
}

export function isAudioException(url: string | undefined, exceptions: readonly string[]): boolean {
  if (!url || exceptions.length === 0) return false;
  const hostname = websiteHostname(url);
  return (
    hostname !== undefined &&
    exceptions.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`))
  );
}
