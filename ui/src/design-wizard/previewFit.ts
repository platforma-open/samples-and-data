/** Fits each wizard preview once: `claim` is true at most once per preview, so the user's pan and zoom stay until the next one. */
export function previewFit<T extends object>() {
  let fitted: T | undefined;
  return {
    claim(preview: T | undefined) {
      if (preview === undefined || preview === fitted) {
        return false;
      }
      fitted = preview;
      return true;
    },
  };
}
