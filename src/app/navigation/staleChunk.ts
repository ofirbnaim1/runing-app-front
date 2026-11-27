/** A screen's code that no longer exists: the app on the phone is from before a deploy (iOS/Chrome/Firefox wording). */
export function isStaleChunkError(message: string): boolean {
  return /is not a valid JavaScript MIME type|dynamically imported module|Importing a module script failed|Unable to preload/i.test(message);
}
