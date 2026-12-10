import { readBuildMetadata } from './tooling/build-metadata.mjs';
import type { NextConfig } from "next";
import withSerwistInit from "@serwist/next";

const withSerwist = withSerwistInit({
  swSrc: "src/app/sw.ts",
  swDest: "public/sw.js",
  disable: process.env.NODE_ENV === "development",
});

const buildInfo = readBuildMetadata();

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_MANCH_COMMIT: buildInfo.commit,
    NEXT_PUBLIC_MANCH_SOURCE_DIRTY: String(buildInfo.sourceDirty),
    NEXT_PUBLIC_MANCH_ENVIRONMENT: buildInfo.environment,
  },
  async headers() {
    return [{ source: "/api/:path*", headers: [{ key: "X-Manch-API-Version", value: "1" }] }];
  },
  devIndicators: false,
};

export default withSerwist(nextConfig);
