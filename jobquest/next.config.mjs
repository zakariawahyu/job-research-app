/** @type {import('next').NextConfig} */
const nextConfig = {
  // pg stays external (native-free but heavy); node:sqlite is a runtime builtin.
  serverExternalPackages: ["pg"],
  experimental: {
    serverActions: { bodySizeLimit: "6mb" },
  },
};

export default nextConfig;
