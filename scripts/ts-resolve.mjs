// Test helper: lets Node (which runs .ts files directly) load modules that use
// extensionless relative imports, as the app's TypeScript does.
// Use: node --import ./scripts/ts-resolve.mjs <test>
import { register } from "node:module";

register("data:text/javascript," + encodeURIComponent(`
export async function resolve(spec, ctx, next) {
  if (spec.startsWith(".") && !/\\.[cm]?[jt]sx?$/.test(spec)) {
    try { return await next(spec + ".ts", ctx); } catch {}
  }
  return next(spec, ctx);
}`));
