// Public links must not contain invite codes, tokens, account details or fragments.
export function publicEntryLink(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) return null;
    if (url.hostname.startsWith("videomeet-private-")) return null;
    return url.href;
  } catch { return null; }
}
