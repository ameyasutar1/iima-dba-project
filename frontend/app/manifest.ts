import type { MetadataRoute } from "next";

// Lets Android (Chrome, Samsung Internet) and iOS install the store to the home
// screen, where it opens in its own window without browser chrome.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ShopSphere",
    short_name: "ShopSphere",
    description: "Electronics, fashion, home and books, delivered across India.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#fafafa",
    theme_color: "#257de0",
    categories: ["shopping"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Cart", url: "/cart" },
      { name: "My orders", url: "/orders" },
    ],
  };
}
