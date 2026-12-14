export default {
  agentRules: false,
  experimental: { agentUpgrade: false },
  distDir: process.env.NEXT_DIST_DIR || ".next",
  devIndicators: false,
  serverExternalPackages: ["@electric-sql/pglite"],
};
