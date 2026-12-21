// Babel config for Expo + NativeWind.
// `jsxImportSource: "nativewind"` enables the `className` prop on RN components;
// the nativewind/babel preset compiles Tailwind classes to styles.
//
// Presets are referenced via require.resolve (absolute paths), NOT bare strings.
// Under pnpm's isolated node_modules, Gradle's release bundle task
// (:app:createBundleReleaseJsAndAssets) runs Metro's babel transformer from a
// different cwd (android/), where bare `babel-preset-expo` is not resolvable
// ("Cannot find module 'babel-preset-expo'"). require.resolve is evaluated here
// (apps/mobile, where both presets are direct deps) and pins an absolute path
// that resolves from any cwd.
module.exports = function (api) {
  api.cache(true);
  return {
    presets: [
      [require.resolve("babel-preset-expo"), { jsxImportSource: "nativewind" }],
      require.resolve("nativewind/babel"),
    ],
  };
};
