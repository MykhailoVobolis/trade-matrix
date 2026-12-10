type AuthStorageArea = "localStorage" | "sessionStorage";

export function createSafeAuthStorage(area: AuthStorageArea) {
  return {
    getItem(name: string) {
      try {
        return window[area].getItem(name);
      } catch {
        return null;
      }
    },
    setItem(name: string, value: string) {
      try {
        window[area].setItem(name, value);
      } catch {
        // Authentication and session recovery must not depend on browser storage.
      }
    },
    removeItem(name: string) {
      try {
        window[area].removeItem(name);
      } catch {
        // Ignore storage failures; callers still keep the current state in memory.
      }
    },
  };
}
