/** @type {import("next").NextConfig} */
const nextConfig = {
  turbopack: {
    root: __dirname,
  },
  // Local dev only: mirror vercel.json's /svc/api rewrite to the FastAPI server.
  async rewrites() {
    if (process.env.NODE_ENV !== "development") return [];
    const backend = process.env.BACKEND_ORIGIN || "http://127.0.0.1:8000";
    return [{ source: "/svc/api/:path*", destination: `${backend}/svc/api/:path*` }];
  },
};

module.exports = nextConfig;
