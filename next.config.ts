import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Toutes les pages dépendent de l'utilisateur connecté et de données financières fraîches :
  // rendu dynamique classique, sans Cache Components.
  cacheComponents: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
