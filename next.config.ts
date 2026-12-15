import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  outputFileTracingIncludes: {
    "/**": ["./data/**", "./scripts/source/india-states.geojson", "./scripts/source/india-outline.geojson"],
  },
};

export default nextConfig;
