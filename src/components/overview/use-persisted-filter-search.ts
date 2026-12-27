import { useEffect, useState } from "react";

export function usePersistedFilterSearch(
  storageKey: string,
  hasSelectedValues: boolean,
) {
  const [searchValue, setSearchValue] = useState(() => {
    if (typeof window === "undefined" || !hasSelectedValues) {
      return "";
    }

    try {
      return window.sessionStorage.getItem(storageKey) ?? "";
    } catch {
      return "";
    }
  });

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    try {
      if (hasSelectedValues && searchValue) {
        window.sessionStorage.setItem(storageKey, searchValue);
      } else {
        window.sessionStorage.removeItem(storageKey);
      }
    } catch {
      // Search persistence is optional when browser storage is unavailable.
    }
  }, [hasSelectedValues, searchValue, storageKey]);

  return [searchValue, setSearchValue] as const;
}
