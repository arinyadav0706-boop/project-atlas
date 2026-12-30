import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { MaterialSymbol } from "./material-symbol";
import * as ms from "./material-symbols.generated";

// PERF-18: each icon is a module of its own, re-exported by name and read as
// `ms.<icon>`, so webpack ships only the icons a bundle names. These tests keep
// that true.

const ROOT = path.resolve(__dirname, "../../../..");
const GENERATED = path.join(__dirname, "material-symbols.generated.ts");
const ICON_DIR = path.join(__dirname, "material-symbols");
const ICONS: string[] = JSON.parse(fs.readFileSync(path.join(ROOT, "scripts/icons/icons.json"), "utf8"));
const PATHS: Record<string, string> = { ...ms };

// Mirrors identifier() in scripts/icons/build-material-symbols.py.
function identifier(entry: string): string {
  const [name = "", rest = ""] = entry.split(":");
  return [name, ...rest.split(",").filter(Boolean).map((part) => part.replace("=", ""))].join("_");
}

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

const IMPORTERS = sourceFiles(path.join(ROOT, "src"))
  .filter((file) => file !== GENERATED && !file.startsWith(ICON_DIR + path.sep))
  .map((file) => ({ file: path.relative(ROOT, file), text: fs.readFileSync(file, "utf8") }))
  .filter(({ text }) => text.includes("material-symbols.generated"));

describe("Material Symbols (PERF-18)", () => {
  it("exports exactly the icons icons.json lists", () => {
    expect(Object.keys(PATHS).sort()).toEqual(ICONS.map(identifier).sort());
    for (const [name, d] of Object.entries(PATHS)) expect(d, name).toMatch(/^M[-\d .MLHVQCZ]+Z$/);
  });

  // A barrel of re-exports only is free of side effects, which is what lets
  // webpack skip it and load just the icon modules a page names.
  it("keeps the index to re-exports, one module per icon", () => {
    const code = fs
      .readFileSync(GENERATED, "utf8")
      .split("\n")
      .filter((line) => line && !line.startsWith("//") && !line.startsWith("/**"));
    const reexports = code.filter((line) => /^export \{ default as (\w+) \} from "\.\/material-symbols\/\1";$/.test(line));
    expect(code.length - reexports.length).toBe(2); // the brand symbol and its type
    expect(reexports).toHaveLength(ICONS.length);
    expect(fs.readdirSync(ICON_DIR).sort()).toEqual(ICONS.map((entry) => `${identifier(entry)}.ts`).sort());
  });

  it("keeps each icon's path as it was", () => {
    expect(ms.home).toBe(
      "M264 -216H360V-456H600V-216H696V-564L480 -726L264 -564ZM192 -144V-600L480 -816L768 -600V-144H528V-384H432V-144ZM480 -471Z",
    );
    expect(ms.delete).toBe(PATHS.delete);
  });

  it("draws the same SVG as before", () => {
    expect(renderToStaticMarkup(createElement(MaterialSymbol, { name: ms.home }))).toBe(
      `<svg viewBox="0 -960 960 960" width="20" height="20" fill="currentColor" aria-hidden="true" focusable="false" class="shrink-0"><path d="${ms.home}"></path></svg>`,
    );
    expect(
      renderToStaticMarkup(createElement(MaterialSymbol, { name: ms.grid_view_fill1_opsz22, size: 22, className: "text-eagle" })),
    ).toBe(
      `<svg viewBox="0 -960 960 960" width="22" height="22" fill="currentColor" aria-hidden="true" focusable="false" class="shrink-0 text-eagle"><path d="${ms.grid_view_fill1_opsz22}"></path></svg>`,
    );
  });

  it("every icon the code names exists", () => {
    const named = new Set(IMPORTERS.flatMap(({ text }) => [...text.matchAll(/\bms\.(\w+)/g)].map((m) => m[1]!)));
    expect(named.size).toBeGreaterThan(100);
    expect([...named].filter((name) => !(name in PATHS))).toEqual([]);
  });

  // Anything but `ms.<icon>` (ms[name], passing ms around, a named import list
  // re-exported as a map) makes webpack keep every icon in that bundle.
  it("only ever reads the icons by name", () => {
    const misuse: string[] = [];
    for (const { file, text } of IMPORTERS) {
      const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
      const visit = (node: ts.Node) => {
        if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier) && node.moduleSpecifier.text.endsWith("material-symbols.generated")) {
          const bindings = node.importClause?.namedBindings;
          const ok = node.importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword || (bindings && ts.isNamespaceImport(bindings) && bindings.name.text === "ms");
          if (!ok) misuse.push(`${file}: import it as \`import * as ms\``);
          return;
        }
        if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier) && node.moduleSpecifier.text.endsWith("material-symbols.generated")) {
          misuse.push(`${file}: re-exports the icons`);
        }
        if (ts.isIdentifier(node) && node.text === "ms") {
          const parent = node.parent;
          const byName = ts.isPropertyAccessExpression(parent) && parent.expression === node;
          if (!byName) misuse.push(`${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`);
        }
        ts.forEachChild(node, visit);
      };
      visit(source);
    }
    expect(misuse).toEqual([]);
  });

  it.skipIf(!hasPython())("is what the generator writes from these paths", () => {
    const script = [
      "import importlib.util, json, sys",
      "spec = importlib.util.spec_from_file_location('gen', sys.argv[1])",
      "gen = importlib.util.module_from_spec(spec)",
      "spec.loader.exec_module(gen)",
      "data = json.load(sys.stdin)",
      "json.dump(gen.render(data['entries'], data['paths'], 960), sys.stdout)",
    ].join("\n");
    const paths = Object.fromEntries(ICONS.map((entry) => [entry, PATHS[identifier(entry)]]));
    const out = execFileSync("python3", ["-c", script, path.join(ROOT, "scripts/icons/build-material-symbols.py")], {
      input: JSON.stringify({ entries: ICONS, paths }),
      encoding: "utf8",
    });
    const files: Record<string, string> = JSON.parse(out);
    expect(Object.keys(files)).toHaveLength(ICONS.length + 1);
    for (const [name, text] of Object.entries(files)) expect(fs.readFileSync(path.join(__dirname, name), "utf8"), name).toBe(text);
  });
});

function hasPython(): boolean {
  try {
    execFileSync("python3", ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}
