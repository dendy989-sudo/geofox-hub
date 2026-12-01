import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/apps", "/hub", "/projects", "/login", "/signup", "/account", "/auth", "/finance", "/taxes", "/api/"] },
    sitemap: "https://geofoxapps.com/sitemap.xml",
  };
}
