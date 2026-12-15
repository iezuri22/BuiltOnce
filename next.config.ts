import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Pages that read the database opt into request-time rendering with
  // `export const dynamic = "force-dynamic"`; marketing pages stay static.
  serverExternalPackages: ["@electric-sql/pglite"],
  // Ship SQL migrations with every server function so first use can migrate.
  outputFileTracingIncludes: { "/**": ["./drizzle/**/*"] },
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
