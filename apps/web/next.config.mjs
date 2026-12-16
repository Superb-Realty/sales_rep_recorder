/** @type {import('next').NextConfig} */
export default {
  transpilePackages: ["@sr/shared"],
  poweredByHeader: false,
  // Test and CI builds set NEXT_DIST_DIR so they never overwrite the folder a running `next dev` is serving from
  // (that clash leaves the dev page without its stylesheet).
  distDir: process.env.NEXT_DIST_DIR || ".next",
};
