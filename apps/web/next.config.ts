import type { NextConfig } from "next";
import path from "path";
import { fileURLToPath } from "url";

const API_ORIGIN = process.env.AUTHORITY_API_ORIGIN ?? "http://127.0.0.1:3001";

const nextConfig: NextConfig = {
  output: 'standalone',
  eslint: {
    ignoreDuringBuilds: true,
  },
  allowedDevOrigins: ["127.0.0.1", "localhost", "192.168.0.18"],
  outputFileTracingRoot: path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../",
  ),
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${API_ORIGIN}/api/:path*`,
      },
      {
        // Health lives outside the API prefix — used by the connectivity probe.
        source: "/health/:path*",
        destination: `${API_ORIGIN}/health/:path*`,
      },
    ];
  },
};

export default nextConfig;
