import type { MetadataRoute } from "next";

/** Search engines may list the public pages, but not accounts, admin or the API. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/api/", "/auth/", "/settings", "/login", "/signup", "/sightings/new"],
    },
  };
}
