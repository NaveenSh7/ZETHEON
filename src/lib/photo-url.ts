/** iNaturalist serves fixed sizes of each photo; uploads only have one. */
export function photoVariant(url: string, size: "square" | "small" | "medium" | "large") {
  return url.startsWith("https://")
    ? url.replace(/\/(square|small|medium|large)\.(\w+)$/, `/${size}.$2`)
    : url;
}
