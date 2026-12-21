import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  /** Transpile workspace packages consumed as TypeScript source */
  transpilePackages: ["@repo/shared", "@repo/db"],

  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**",
      },
      {
        protocol: "http",
        hostname: "**",
      },
    ],
  },

  async rewrites() {
    return [
      {
        source: "/api/v1/:path*",
        destination: "http://localhost:4000/api/v1/:path*",
      },
    ];
  },

  /** Enable webpack to resolve .js extensions to .ts files in workspace packages */
  webpack: (config) => {
    // Resolve .js → .ts for workspace packages using NodeNext module resolution
    config.resolve = config.resolve ?? {};
    config.resolve.extensionAlias = {
      ".js": [".ts", ".tsx", ".js"],
      ".jsx": [".tsx", ".jsx"],
    };
    return config;
  },
};

export default nextConfig;
