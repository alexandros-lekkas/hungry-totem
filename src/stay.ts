/**
 * Asks the browser not to throw away what it remembers for this page when the disk gets full. Chrome and Safari decide by
 * themselves and say nothing; Firefox would put a question in front of the player, so it is not asked there. Safari also
 * forgets a page after seven days of browsing without a visit to it. Nothing here changes that, only the app on the home screen does.
 */
export const asksAloud = (ua: string): boolean => /Firefox\//.test(ua);

/** After a match: Chrome says yes to pages people really use. True when it is safe now. */
export async function stay(nav: Pick<Navigator, 'storage' | 'userAgent'> = navigator): Promise<boolean> {
  try {
    if (await nav.storage.persisted()) return true;
    return !asksAloud(nav.userAgent) && await nav.storage.persist();
  } catch {
    // An old browser, or one that keeps nothing.
    return false;
  }
}
