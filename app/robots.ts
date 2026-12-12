import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
    },
    sitemap: "https://treeswap.bittrees.org/sitemap.xml",
    host: "https://treeswap.bittrees.org",
  };
}
