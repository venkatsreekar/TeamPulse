import type { NextConfig } from "next";

const strapiOrigin = (process.env.STRAPI_API_URL || "http://127.0.0.1:1337/api").replace(
  /\/api\/?$/,
  ""
);

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      {
        source: "/uploads/:path*",
        destination: `${strapiOrigin}/uploads/:path*`,
      },
    ];
  },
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
