import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: "https://treeswap.bittrees.org/",
      lastModified: new Date("2026-12-12"),
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: "https://treeswap.bittrees.org/app",
      lastModified: new Date("2026-12-12"),
      changeFrequency: "weekly",
      priority: 0.9,
    },
  ];
}
