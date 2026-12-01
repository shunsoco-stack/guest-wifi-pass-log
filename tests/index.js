const { registerHooks } = require("node:module");

// Let Node's built-in TypeScript support resolve the extensionless imports Next accepts.
registerHooks({
  resolve(specifier, context, nextResolve) {
    const extensionless = context.parentURL?.endsWith(".ts") && /^\.\/[^/.]+$/.test(specifier);
    const result = nextResolve(extensionless ? specifier + ".ts" : specifier, context);
    return result.url.endsWith(".ts") ? { ...result, format: "module-typescript" } : result;
  },
});

function load(file) {
  require(file);
}

load("./domain.test.js");
load("./data.test.js");
load("./pwa.test.js");
