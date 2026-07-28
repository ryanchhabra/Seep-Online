import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Lets the dev server accept requests from other devices on the LAN
  // (e.g. testing on a second laptop) instead of only localhost.
  allowedDevOrigins: process.env.LAN_DEV_ORIGIN
    ? [process.env.LAN_DEV_ORIGIN]
    : undefined,
};

export default nextConfig;
