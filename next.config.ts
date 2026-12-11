import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["bcryptjs", "@prisma/client", "prisma"],
  allowedDevOrigins: ["127.0.0.1", "e6nmurcitv.preview.c38.airoapp.ai"],
  webpack(config) {
    config.resolve.fallback = {
      ...config.resolve.fallback,
      "react-is": require.resolve("next/dist/compiled/react-is"),
    };
    return config;
  },
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
      ],
    }];
  },
};

export default nextConfig;
