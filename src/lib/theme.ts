/** The colours themselves are in src/app/globals.css, under the same ids. */
export const THEMES = [
  {
    id: "forest",
    name: "Green and black",
    detail: "Black pages with shades of forest green",
    /** Tints the browser's own toolbar on phones. Matches --deep. */
    toolbar: "#0a2410",
  },
  {
    id: "blue",
    name: "Light blue",
    detail: "White pages with deep blue and marigold",
    toolbar: "#131c5e",
  },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];

/** Green and black, until someone picks another on the settings page. */
export const DEFAULT_THEME = THEMES[0];

const STORAGE_KEY = "zetheon-theme";
const TOOLBAR_ID = "theme-toolbar";

/**
 * Runs in <head> before anything is painted, so a saved theme never flashes the
 * default one first. Does the same as applyTheme, for the saved theme.
 */
export const savedThemeScript = `(function () {
  try {
    var toolbars = ${JSON.stringify(Object.fromEntries(THEMES.map((theme) => [theme.id, theme.toolbar])))};
    var saved = localStorage.getItem("${STORAGE_KEY}");
    if (!saved || !Object.hasOwn(toolbars, saved)) return;
    document.documentElement.dataset.theme = saved;
    var meta = document.createElement("meta");
    meta.id = "${TOOLBAR_ID}";
    meta.name = "theme-color";
    meta.content = toolbars[saved];
    document.head.prepend(meta);
  } catch (error) {}
})()`;

function applyTheme(id: ThemeId) {
  document.documentElement.dataset.theme = id;
  // Browsers use the first theme-color they find, so this one goes ahead of the default.
  let meta = document.getElementById(TOOLBAR_ID) as HTMLMetaElement | null;
  if (!meta) {
    meta = document.createElement("meta");
    meta.id = TOOLBAR_ID;
    meta.name = "theme-color";
    document.head.prepend(meta);
  }
  meta.content = THEMES.find((theme) => theme.id === id)!.toolbar;
}

export function chooseTheme(id: ThemeId) {
  applyTheme(id);
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // Storage is blocked. The theme still applies until the page is reloaded.
  }
}

export function currentTheme(): ThemeId {
  const id = document.documentElement.dataset.theme;
  return THEMES.find((theme) => theme.id === id)?.id ?? DEFAULT_THEME.id;
}

export function onThemeChange(listener: () => void) {
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

/**
 * The current theme's value for a colour in globals.css, for code that draws
 * its own pixels. The theme is only changed on the settings page, which has no
 * maps, so reading this once when a map is created is enough.
 */
export const themeColor = (name: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
