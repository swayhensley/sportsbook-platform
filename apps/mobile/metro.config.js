// Metro config — pnpm + Turborepo monorepo wiring, per ADR-0008 §1.
//
// Chosen approach: keep pnpm's default `node-linker=isolated` for the whole repo
// (the money-path apps apps/api / apps/web keep strict resolution — switching to
// node-linker=hoisted duplicates React and breaks web's test renderer). Confine
// ALL React Native / Expo resolution quirks to this file:
//
// - watchFolders: the monorepo root, so edits to packages/shared hot-reload.
// - nodeModulesPaths: app-local first, then the monorepo root store.
// - Hierarchical lookup stays ENABLED (Metro default) so Metro can walk pnpm's
//   nested `.pnpm/<pkg>@<ver>/node_modules/` symlink tree.
// - resolveRequest fallback (below): the native-embed bundler that EAS runs
//   (`expo export:embed --eager`) uses a stricter "Expo Autolinking" resolver
//   that cannot find some pnpm-nested peers — notably `@expo/metro-runtime`,
//   which expo-router imports but pnpm does not surface where that resolver
//   looks. We catch those misses and resolve the package from apps/mobile's own
//   dependency tree. This is why `@expo/metro-runtime` is also a direct dep in
//   package.json. Scoped entirely to apps/mobile — no repo-wide install change.
const { getDefaultConfig } = require("expo/metro-config");
const { withNativeWind } = require("nativewind/metro");
const path = require("path");

const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, "../..");

const config = getDefaultConfig(projectRoot);

// 1. Watch the whole monorepo so shared-package edits trigger a rebuild.
config.watchFolders = [monorepoRoot];

// 2. Resolve from the app first, then the monorepo root store; hierarchical
//    lookup (default) still walks pnpm's nested .pnpm symlink tree.
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, "node_modules"),
  path.resolve(monorepoRoot, "node_modules"),
];

// 3. pnpm-nested-peer fallback. When the default resolver (incl. the
//    export:embed autolinking variant) fails to resolve a bare package/subpath
//    that IS reachable from apps/mobile's own dependency tree, resolve it there.
//    This catches pnpm-nested deps the strict resolver misses (@expo/metro-runtime,
//    react-native-css-interop/jsx-runtime, …) without a per-package whitelist.
//    Requires those packages to be direct deps of apps/mobile (see package.json)
//    so Node resolution from the app root can find them.
const defaultResolveRequest = config.resolver.resolveRequest;

config.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolve = defaultResolveRequest ?? context.resolveRequest;
  try {
    return resolve(context, moduleName, platform);
  } catch (error) {
    try {
      return {
        type: "sourceFile",
        filePath: require.resolve(moduleName, {
          paths: [projectRoot, monorepoRoot],
        }),
      };
    } catch {
      throw error;
    }
  }
};

module.exports = withNativeWind(config, { input: "./global.css" });
