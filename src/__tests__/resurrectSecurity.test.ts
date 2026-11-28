// @vitest-environment node
/**
 * Resurrect key-safety and structure checks.
 *
 * Feature: resurrect, task 11.6
 * Validates: Requirements 7.2, 7.3, 12.13, 21.10
 *
 * IMPORTANT: this test must never open `.env.local`. That file holds the founder's
 * real key. Everything here reads source files, `.env.example`, `.gitignore`,
 * `package.json` and (optionally) the build output only. Failure messages list
 * file paths and line numbers, never file contents.
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "../..");
const SRC = path.join(ROOT, "src");
const FAKE_KEY = "test-key-not-real";
const TEXT_EXT = new Set([".ts", ".tsx", ".js", ".mjs", ".css", ".json"]);

/** Recursively list files under a directory (relative to ROOT), text types only. */
function walk(dir: string, onlyText = true): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const full = path.join(entry.parentPath, entry.name);
    if (onlyText && !TEXT_EXT.has(path.extname(full))) continue;
    out.push(full);
  }
  return out;
}

const rel = (p: string) => path.relative(ROOT, p);
const read = (p: string) => fs.readFileSync(p, "utf8");

/** Return "path:line" for every line matching the pattern. Never returns content. */
function findLines(files: string[], pattern: RegExp): string[] {
  const hits: string[] = [];
  for (const f of files) {
    read(f)
      .split("\n")
      .forEach((line, i) => {
        if (pattern.test(line)) hits.push(`${rel(f)}:${i + 1}`);
      });
  }
  return hits;
}

const clientFiles = [
  ...walk(path.join(SRC, "components")),
  ...walk(path.join(SRC, "hooks")),
  ...walk(path.join(SRC, "types")),
  ...["resurrect.ts", "resurrectTemplate.ts", "resurrectClient.ts"].map((f) =>
    path.join(SRC, "lib", f),
  ),
].filter((f) => fs.existsSync(f));

const SERVER_ONLY_LIBS = ["claude.ts", "resurrectDraft.ts"].map((f) => path.join(SRC, "lib", f));

// Matches import/export-from/dynamic import of the two server-only modules, alias or relative.
const SERVER_IMPORT =
  /(?:from|import)\s*\(?\s*["'](?:@\/lib\/|(?:\.{1,2}\/)+(?:lib\/)?|\.\/)(?:claude|resurrectDraft)["']/;

describe("Resurrect key safety: client-importable files", () => {
  it("scans a non-trivial set of client files", () => {
    expect(clientFiles.length).toBeGreaterThan(10);
  });

  it("never mention ANTHROPIC_API_KEY or @anthropic-ai/sdk", () => {
    const hits = findLines(clientFiles, /ANTHROPIC_API_KEY|@anthropic-ai\/sdk/);
    expect(hits, `Found in: ${hits.join(", ")}`).toEqual([]);
  });

  it("never import the server-only modules claude or resurrectDraft", () => {
    const hits = findLines(clientFiles, SERVER_IMPORT);
    expect(hits, `Found in: ${hits.join(", ")}`).toEqual([]);
  });

  it("only src/app/api and the server-only libs import the server-only modules", () => {
    const apiDir = path.join(SRC, "app", "api") + path.sep;
    const allowed = (f: string) =>
      f.startsWith(apiDir) || SERVER_ONLY_LIBS.includes(f) || f.startsWith(path.join(SRC, "__tests__") + path.sep);
    const others = walk(SRC).filter((f) => !allowed(f));
    const hits = findLines(others, SERVER_IMPORT);
    expect(hits, `Found in: ${hits.join(", ")}`).toEqual([]);
  });
});

describe("Resurrect key safety: server-only guard and packages", () => {
  for (const file of SERVER_ONLY_LIBS) {
    it(`${rel(file)} has import "server-only" as its first import`, () => {
      const lines = read(file).split("\n");
      const firstImport = lines.find((l) => /^\s*import\b/.test(l));
      expect(firstImport?.trim()).toMatch(/^import\s+["']server-only["'];?$/);
    });
  }

  it("lists server-only as a dependency and pins @anthropic-ai/sdk exactly", () => {
    const pkg = JSON.parse(read(path.join(ROOT, "package.json")));
    expect(pkg.dependencies["server-only"]).toBeTruthy();
    const sdk: string = pkg.dependencies["@anthropic-ai/sdk"];
    expect(sdk).toMatch(/^\d+\.\d+\.\d+$/);
    expect(sdk).not.toMatch(/[\^~]/);
  });
});

describe("Resurrect key safety: environment files", () => {
  it("has no NEXT_PUBLIC_ variable for the key", () => {
    // `.env.local` is deliberately skipped: it holds the real key and must never be read here.
    const envFiles = fs
      .readdirSync(ROOT)
      .filter((n) => n.startsWith(".env") && n !== ".env.local")
      .map((n) => path.join(ROOT, n))
      .filter((p) => fs.statSync(p).isFile());
    const files = [
      ...walk(SRC).filter((f) => !f.startsWith(path.join(SRC, "__tests__") + path.sep)),
      path.join(ROOT, "next.config.ts"),
      path.join(ROOT, ".env.example"),
      ...envFiles,
    ].filter((f) => fs.existsSync(f));
    // A variable name that starts with NEXT_PUBLIC_ and contains a key-like word.
    const pattern = /NEXT_PUBLIC_[A-Z0-9_]*(?:ANTHROPIC|CLAUDE|API_KEY|KEY)/i;
    const hits = findLines([...new Set(files)], pattern);
    expect(hits, `Found in: ${hits.join(", ")}`).toEqual([]);
  });

  it(".env.example has an empty ANTHROPIC_API_KEY= value", () => {
    const lines = read(path.join(ROOT, ".env.example")).split("\n");
    const keyLines = lines.filter((l) => /^\s*ANTHROPIC_API_KEY\s*=/.test(l));
    expect(keyLines).toHaveLength(1);
    expect(keyLines[0].replace(/^\s*ANTHROPIC_API_KEY\s*=/, "").trim()).toBe("");
  });

  it(".gitignore ignores .env.local but keeps .env.example", () => {
    const rules = read(path.join(ROOT, ".gitignore"))
      .split("\n")
      .map((l) => l.trim());
    expect(rules).toContain(".env*");
    expect(rules).toContain("!.env.example");
    expect(rules.indexOf("!.env.example")).toBeGreaterThan(rules.indexOf(".env*"));
  });
});

describe("Resurrect key safety: build output", () => {
  it("has no key name or test key value in .next/static", (ctx) => {
    const staticDir = path.join(ROOT, ".next", "static");
    if (!fs.existsSync(staticDir)) {
      ctx.skip("no build output found; run npm run build first");
      return;
    }
    const files = walk(staticDir, false);
    expect(files.length).toBeGreaterThan(0);
    const hits: string[] = [];
    for (const f of files) {
      const text = fs.readFileSync(f, "latin1");
      if (text.includes("ANTHROPIC_API_KEY") || text.includes(FAKE_KEY)) hits.push(rel(f));
    }
    expect(hits, `Found in: ${hits.join(", ")}`).toEqual([]);
  });
});
