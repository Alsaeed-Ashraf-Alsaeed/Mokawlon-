// منصة مقاولون — the sign-in mode reaches the browser at build: next.config inlines it, the browser reads the
// inlined value, the server refuses to start in another; and `next dev` alone may send /api/v1 to the API.
import { afterEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  PHASE_ANALYZE, PHASE_DEVELOPMENT_SERVER, PHASE_EXPORT, PHASE_INFO, PHASE_PRODUCTION_BUILD, PHASE_PRODUCTION_SERVER, PHASE_TEST,
} from "next/constants";
import { apiRewrites } from "../../../next.config";

const webapp = (p: string) => readFileSync(join(__dirname, "..", "..", "..", p), "utf8");

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("builtSignIn: the browser's reading of the mode", () => {
  // Next replaces the literal at build; here nothing does, so the module reads the environment it is loaded in.
  const load = async (value: string | undefined) => {
    vi.resetModules();
    vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", value);
    return (await import("../auth/builtSignIn")).builtSignIn;
  };

  it("is api only when the build said api", async () => {
    expect(await load("api")).toBe("api");
  });

  it("is Firebase for every other value, the empty one a build with none gets included", async () => {
    for (const value of [undefined, "", "firebase", "API", "api "]) expect(await load(value)).toBe("firebase");
  });

  it("reads the one spelling Next replaces, and imports nothing a browser must not load", () => {
    const src = webapp("src/lib/auth/builtSignIn.ts");
    expect(src).toContain("process.env.MOKAWLON_BUILT_FOR_SIGN_IN === 'api'");
    expect(src).not.toMatch(/^import /m);
  });
});

describe("next.config: the build's mode, inlined", () => {
  const config = async (signIn: string | undefined) => {
    vi.resetModules();
    vi.stubEnv("MOKAWLON_SIGN_IN", signIn);
    return (await import("../../../next.config")).default(PHASE_PRODUCTION_BUILD);
  };

  it("copies MOKAWLON_SIGN_IN into env as MOKAWLON_BUILT_FOR_SIGN_IN, empty when there is none", async () => {
    expect((await config("api")).env).toEqual({ MOKAWLON_BUILT_FOR_SIGN_IN: "api" });
    expect((await config(undefined)).env).toEqual({ MOKAWLON_BUILT_FOR_SIGN_IN: "" });
  });

  it("the server's start check is given that literal, as written", () => {
    expect(webapp("src/instrumentation-node.ts")).toContain(
      "refuseSignInBuildMismatch(process.env.MOKAWLON_BUILT_FOR_SIGN_IN, process.env);");
  });

  it("the image's build stage has the value before it builds, Firebase by default", () => {
    const docker = webapp("Dockerfile");
    const build = docker.indexOf("npm run build");
    const arg = docker.indexOf("ARG MOKAWLON_SIGN_IN=firebase\nENV MOKAWLON_SIGN_IN=$MOKAWLON_SIGN_IN\n");
    expect(arg).toBeGreaterThan(docker.indexOf("FROM node:22-alpine AS builder"));
    expect(arg).toBeLessThan(build);
  });
});

describe("apiRewrites: /api/v1 to the API, under `next dev` only, by Next's phase", () => {
  it("is nothing when no origin is named", () => {
    expect(apiRewrites({}, PHASE_PRODUCTION_BUILD)).toEqual([]);
    expect(apiRewrites({ MOKAWLON_API_ORIGIN: "" }, PHASE_DEVELOPMENT_SERVER)).toEqual([]);
  });

  it("sends /api/v1 and everything under it to the named origin", () => {
    const want = [{ source: "/api/v1/:path*", destination: "http://localhost:3117/api/v1/:path*" }];
    expect(apiRewrites({ MOKAWLON_API_ORIGIN: "http://localhost:3117", NODE_ENV: "development" }, PHASE_DEVELOPMENT_SERVER)).toEqual(want);
    expect(apiRewrites({ MOKAWLON_API_ORIGIN: "http://localhost:3117/" }, PHASE_DEVELOPMENT_SERVER)).toEqual(want);
  });

  it("REFUSES EVERY PHASE BUT THE DEVELOPMENT SERVER'S, whatever NODE_ENV says: every visitor would reach the API as one address", () => {
    for (const phase of [PHASE_PRODUCTION_BUILD, PHASE_PRODUCTION_SERVER, PHASE_EXPORT, PHASE_ANALYZE, PHASE_TEST, PHASE_INFO, ""]) {
      for (const nodeEnv of ["development", "production", undefined]) {
        expect(() => apiRewrites({ MOKAWLON_API_ORIGIN: "http://localhost:3117", NODE_ENV: nodeEnv }, phase), `${phase} ${nodeEnv}`)
          .toThrow(/for `next dev` only/);
      }
    }
  });

  it("a build that names one is refused as its config loads, NODE_ENV=development included (the round-2 review's command)", async () => {
    vi.stubEnv("MOKAWLON_API_ORIGIN", "http://localhost:3117");
    vi.stubEnv("NODE_ENV", "development");
    const config = (await import("../../../next.config")).default;
    expect(() => config(PHASE_PRODUCTION_BUILD)).toThrow(/for `next dev` only/);
    expect(() => config(PHASE_PRODUCTION_SERVER)).toThrow(/for `next dev` only/);
  });

  it("refuses anything but a bare http(s) origin, and does not print it", () => {
    for (const bad of ["localhost:3117", "ftp://api.example.invalid", "http://api.example.invalid/api", "http://who:Pass-3307@api.example.invalid", "http://api.example.invalid?x=1"]) {
      let message = "";
      try {
        apiRewrites({ MOKAWLON_API_ORIGIN: bad }, PHASE_DEVELOPMENT_SERVER);
      } catch (err) {
        message = (err as Error).message;
      }
      expect(message, bad).toMatch(/must be a bare http\(s\) origin/);
      expect(message).not.toContain("example.invalid");
      expect(message).not.toContain("Pass-3307");
    }
  });

  it("is what next.config hands Next, before the filesystem", async () => {
    vi.stubEnv("MOKAWLON_API_ORIGIN", "http://localhost:3117");
    vi.stubEnv("NODE_ENV", "development");
    const nextConfig = (await import("../../../next.config")).default(PHASE_DEVELOPMENT_SERVER);
    expect(await nextConfig.rewrites!()).toEqual({
      beforeFiles: [{ source: "/api/v1/:path*", destination: "http://localhost:3117/api/v1/:path*" }],
      afterFiles: [],
      fallback: [],
    });
  });
});
