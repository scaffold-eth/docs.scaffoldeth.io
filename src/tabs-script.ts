// Tab choice for src/tabs.tsx: kept in an <html> attribute (CSS shows the
// matching panel) and in localStorage. No "use client" here, so the server
// layout can render the inline script and the client component reuses it.

export const htmlAttr = (key: string) => `data-tab-${key}`;
export const storageKey = (key: string) => `tab:${key}`;

// Becomes an inline script via toString, so it may use only globals: keep the
// attribute and storage names in sync with the helpers above.
export function applyChosenTab(key: string) {
  try {
    const value = new URLSearchParams(location.search).get(key) ?? localStorage.getItem("tab:" + key);
    if (value) document.documentElement.setAttribute("data-tab-" + key, value);
    else document.documentElement.removeAttribute("data-tab-" + key);
  } catch {}
}

export const chosenTabScript = (key: string) => `(${applyChosenTab})(${JSON.stringify(key)})`;
