import js from "@eslint/js";
import tseslint from "typescript-eslint";

const vendorSdks = ["@anthropic-ai/*", "openai", "resend", "twilio", "sarvamai", "@deepgram/*", "@aws-sdk/*", "microsoft-cognitiveservices-speech-sdk"];

export default tseslint.config(
  { ignores: ["**/node_modules/**", "**/dist/**", "**/.next/**", "**/.expo/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { rules: { "@typescript-eslint/no-explicit-any": "error" } },
  // Boundary: packages never import apps.
  {
    files: ["packages/**/*.{ts,tsx}"],
    rules: { "no-restricted-imports": ["error", { patterns: [{ group: ["@sr/mobile", "@sr/web", "@sr/worker", "**/apps/**"], message: "packages must not import apps" }] }] },
  },
  // Boundary: apps never import each other; vendor SDKs only inside worker adapters.
  ...["mobile", "web", "worker"].map((app) => ({
    files: [`apps/${app}/**/*.{ts,tsx}`],
    ignores: app === "worker" ? ["apps/worker/src/adapters/**"] : [],
    rules: {
      "no-restricted-imports": ["error", {
        patterns: [
          { group: ["@sr/mobile", "@sr/web", "@sr/worker", "**/apps/**"].filter((g) => g !== `@sr/${app}`), message: "apps must not import other apps" },
          { group: vendorSdks, message: "vendor SDKs only inside apps/worker/src/adapters" },
        ],
      }],
    },
  })),
);
