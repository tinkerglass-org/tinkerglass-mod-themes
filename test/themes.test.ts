import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { test } from "node:test";
import contract from "../contract.json" with { type: "json" };

const HERE = dirname(fileURLToPath(import.meta.url));
const MOD = resolve(HERE, "..");
const PLATFORM = process.env.TG_PLATFORM ?? resolve(MOD, "../tinkerglass");
const manifestJson = JSON.parse(readFileSync(join(MOD, "mod.json"), "utf8"));

const modImport = (rel: string) => import(pathToFileURL(join(PLATFORM, rel)).href);

test("stock hooks, custom.conf, and dynamic run/ui/palette updates work end-to-end", async (t) => {
  const { ccSanitized } = await modImport("host/testing.ts");
  const { tmpDir } = await modImport("host/leftovers.ts");
  if (process.platform !== "linux") {
    t.skip("requires Linux cc");
    return;
  }
  const tmp = tmpDir("theme-");
  try {
    const bin = join(tmp, "driver");
    ccSanitized(bin, join(HERE, "driver.c"), [
      "-std=gnu11", "-Wall", "-Wextra", "-Wno-unused-parameter",
      "-I", MOD, "-I", join(PLATFORM, "device/sdk"),
    ]);
    execFileSync(bin, [], { env: { ...process.env, TG_TEST_RUN_DIR: tmp }, stdio: "inherit" });
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("manifest validates with live palette config and custom.conf data slot", async () => {
  const { needsReload, validateManifest } = await modImport("host/core/src/mod/manifest.ts");
  const { settingsText } = await modImport("host/core/src/plan.ts");
  const manifest = validateManifest(manifestJson);
  assert.equal(manifest.schema, 3);
  assert.equal(manifest.sdk, "^1.6.0");
  assert.equal(manifest.requires?.["core.settings"], "^1.10.0");
  assert.equal(manifest.default, false);
  const config = manifest.config!;
  assert.deepEqual(config.palette.options, contract.theme.names);
  assert.equal(config.palette.default, "Tinkerglass");
  assert.equal(needsReload(manifest, ["palette", "dark", "dji_menus"]), false);
  assert.equal(config.palette.options[0], "Tinkerglass");
  assert.ok(!config.palette.options.includes("Original"));
  assert.equal(config.dark.default, true);
  assert.deepEqual(config.dark.when, { palette: contract.theme.names.filter((n) => !["DJI", "Custom"].includes(n)) });
  // DJI never colors DJI's menus: no switch there
  assert.equal(config.dji_menus.default, true);
  assert.deepEqual(config.dji_menus.when, { palette: contract.theme.names.filter((n) => n !== "DJI") });
  assert.equal(manifest.data?.custom.file, "custom.conf");
  const lines = settingsText([{ id: manifest.id, manifest, files: [] } as never]);
  assert.match(lines, /^live\tthemes\tpalette$/m);
  assert.match(lines, /^live\tthemes\tdark$/m);
  assert.match(lines, /^live\tthemes\tdji_menus$/m);
});

const key = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "_");
const named = contract.theme.names.filter((n) => n !== "Custom").map(key);

const luminance = (argb: number) => [16, 8, 0].map((s) => {
  const v = ((argb >>> s) & 255) / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}).reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a: number, b: number) =>
  (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05);

const twoLooks = named.filter((n) => n !== "dji");

test("every palette but DJI has a light variant, and a style has a value for each tg_style field", () => {
  assert.deepEqual(Object.keys(contract.theme_light), twoLooks);
  for (const block of [contract.theme_style, contract.theme_light_style])
    for (const [name, style] of Object.entries(block)) {
      assert.ok(named.includes(name), name);
      assert.equal(style.length, contract.theme.style_fields.length, name);
    }
  assert.deepEqual(Object.keys(contract.theme_style).filter((n) => n !== "dji"), Object.keys(contract.theme_light_style));
  for (const [name, colors] of Object.entries(contract.theme_console)) {
    assert.ok(named.includes(name), name);
    assert.equal(colors.length, contract.theme.roles.length, name);
  }
});

test("each named palette keeps body text and selected controls readable", () => {
  const all = [...named.map((n) => [n, (contract.theme as unknown as Record<string, number[]>)[n]] as const),
               ...twoLooks.map((n) => [`${n} (light)`, (contract.theme_light as Record<string, number[]>)[n]] as const)];
  for (const [name, colors] of all) {
    assert.equal(colors.length, contract.theme.roles.length, name);
    const at = (role: string) => colors[contract.theme.roles.indexOf(role)];
    for (const fg of ["text", "muted"])
      for (const bg of ["card", "rail", "tile", "selection", "chip"])
        assert.ok(contrast(at(fg), at(bg)) >= 4.5, `${name}: ${fg} on ${bg}`);
    assert.ok(contrast(at("accent"), at("accent_ink")) >= 4.5, name);
  }
});

test("standalone panel renders active theme preview, selector, and conditional Custom pickers", async () => {
  const { validateManifest } = await modImport("host/core/src/mod/manifest.ts");
  const { compile } = await modImport("node_modules/svelte/src/compiler/index.js");
  const { render } = await modImport("node_modules/svelte/src/server/index.js");
  const manifest = validateManifest(manifestJson);

  const source = join(HERE, "../web/Panel.svelte");
  const tmp = mkdtempSync(join(PLATFORM, ".panel-test-"));
  try {
    const compiled = join(tmp, "Panel.mjs");
    const raw = readFileSync(source, "utf8")
      .replace(`import type { PanelClient } from "#tg/panel";`, "")
      .replace(`import contract from "../contract.json" with { type: "json" };`,
        `const contract = ${JSON.stringify(contract)};`);
    writeFileSync(compiled, compile(raw, { filename: source, generate: "server" }).js.code);
    const { default: Panel } = await import(pathToFileURL(compiled).href);
    const mockClient = (m: typeof manifest) => ({
      manifest: m,
      getConfig: async () => ({}),
      setConfig: async () => {},
      readData: async () => null,
      writeData: async () => {},
    });

    const html = render(Panel, { props: { client: mockClient(manifest) } }).body;
    const cards = [...html.matchAll(/<article\b[^>]*data-theme="([^"]+)"[\s\S]*?<\/article>/g)];
    assert.deepEqual(cards.map((c) => c[1]), ["Tinkerglass"]);
    assert.match(cards[0][0], /Default/);
    assert.match(html, /<select\b[^>]*id="themes-palette"/);
    assert.match(html, /<input\b[^>]*id="themes-dark"[^>]*checked/);
    const lightManifest = { ...manifest, config: { ...manifest.config!, dark: { ...manifest.config!.dark, default: false } } };
    const light = render(Panel, { props: { client: mockClient(lightManifest) } }).body;
    const lightCard = (contract.theme_light.tinkerglass[contract.theme.roles.indexOf("card")] & 0xffffff).toString(16).padStart(6, "0");
    assert.match(light, new RegExp(`--card:\\s*#${lightCard}`), "Dark mode off previews the light variant");
    assert.doesNotMatch(html, /type="color"/);

    const palettes = Object.fromEntries(Object.entries(contract.theme)
      .filter((entry): entry is [string, number[]] => typeof entry[1][0] === "number"));
    for (const name of contract.theme.names) {
      const m = { ...manifest, config: { ...manifest.config!, palette: { ...manifest.config!.palette, default: name } } };
      const selected = render(Panel, { props: { client: mockClient(m) } }).body;
      const previews = [...selected.matchAll(/<article\b[^>]*data-theme="([^"]+)"[\s\S]*?<\/article>/g)];
      assert.equal(previews.length, 1, name);
      assert.equal(previews[0][1], name);
      if (name !== "Custom") assert.doesNotMatch(selected, /type="color"/);
      assert.equal(/id="themes-dark"/.test(selected), [manifest.config!.dark!.when!.palette].flat().includes(name), `${name}: Dark mode`);
      assert.equal(/id="themes-dji-menus"/.test(selected), name !== "DJI", `${name}: Color DJI's menus`);
      const palette = palettes[name === "Custom" ? "tinkerglass" : key(name)];
      for (const [css, role] of [["card", "card"], ["edge", "card_edge"], ["accent", "accent"], ["ink", "accent_ink"]]) {
        const hex = (palette[contract.theme.roles.indexOf(role)] & 0xffffff).toString(16).padStart(6, "0");
        assert.match(previews[0][0], new RegExp(`--${css}:\\s*#${hex}`), name);
      }
    }

    const customManifest = {
      ...manifest,
      config: { ...manifest.config!, palette: { ...manifest.config!.palette, default: "Custom" } },
    };
    const custom = render(Panel, { props: { client: mockClient(customManifest) } }).body;
    const pickers = [...custom.matchAll(/<input\b[^>]*type="color"[^>]*>/g)].map((m) => m[0]);
    assert.equal(pickers.length, contract.theme.roles.length);
    for (const role of contract.theme.roles)
      assert.ok(pickers.some((p) => p.includes(`id="themes-${role}"`)), role);
    assert.match(custom, /data-theme="Custom"/);
    assert.match(pickers.find((p) => p.includes('id="themes-card"'))!, /value="#0b1315"/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

// The update from a released version, through the platform's settings code: tgd writes the settings file as each
// version's schema allows, tgc reads it for the mod. A screen is what test/migrate.c prints: the console's published
// palette and the palette DJI's menus get. Needs the releases' commits (a full clone); without them the old screens are
// not compared.
test("an update changes nobody's screen: a saved Original becomes Tinkerglass with DJI's menus left alone", async (t) => {
  if (process.platform !== "linux") {
    t.skip("requires Linux cc");
    return;
  }
  const { validateManifest } = await modImport("host/core/src/mod/manifest.ts");
  const { settingsText } = await modImport("host/core/src/plan.ts");
  const { buildHostTgd } = await modImport("device/runtime/tgd/test/hostbuild.ts");
  const { tmpDir } = await modImport("host/leftovers.ts");
  const tmp = tmpDir("theme-update-");
  const git = (...args: string[]) => spawnSync("git", ["-C", MOD, ...args], { encoding: "utf8", maxBuffer: 1 << 26 });
  const cc = (out: string, themes: string, flags: string[]) => execFileSync("cc", [
    "-std=gnu11", "-O1", "-w", "-DTG_HOST", `-DTHEMES_C="${themes}"`, ...flags,
    "-I", join(PLATFORM, "device/sdk"), "-I", join(PLATFORM, "device/runtime/common"),
    "-o", out, join(HERE, "migrate.c"), join(PLATFORM, "device/runtime/common/tgc.c"), "-ldl", "-lpthread",
  ], { stdio: "inherit" });
  try {
    const tgd = join(tmp, "tgd");
    // the platform reads TG_PLATFORM as the goggles' model, these tests as its checkout
    const checkout = process.env.TG_PLATFORM;
    delete process.env.TG_PLATFORM;
    try { buildHostTgd(PLATFORM, tgd); }
    finally { if (checkout !== undefined) process.env.TG_PLATFORM = checkout; }
    cc(join(tmp, "after"), join(MOD, "themes.c"), ["-I", MOD]);
    const schema = (json: string) => settingsText([{ id: "themes", manifest: validateManifest(JSON.parse(json)), files: [] } as never]);
    const now = schema(readFileSync(join(MOD, "mod.json"), "utf8"));
    // each release as its own tree: its code and its settings schema
    const releases: { tag: string; schema: string; options: string[] }[] = [];
    // by commit: a clone may carry other tags of these names
    for (const [tag, commit] of [["v0.3.0", "d0a72081b38adb03cb2e503f905e3f021c657706"], ["v0.4.0", "baad5d68e53c01e5b73d64f69915ede92fb6a55e"], ["v0.5.0", "483835e63ae8feeaed0d4f143ae94ad174dfdc63"]]) {
      const files = ["themes.c", "palette.h", "gen/tg_themes_contract.h", "mod.json"].map((f) => git("show", `${commit}:${f}`));
      if (files.some((f) => f.status !== 0)) continue;
      const dir = join(tmp, tag);
      mkdirSync(join(dir, "gen"), { recursive: true });
      ["themes.c", "palette.h", "gen/tg_themes_contract.h"].forEach((f, i) => writeFileSync(join(dir, f), files[i].stdout));
      // DJI, whose menus stay as they are, came with 0.5.0 and theme_stock
      cc(join(tmp, `before-${tag}`), join(dir, "themes.c"), [`-DBEFORE=${files[1].stdout.includes("theme_stock(") ? "theme_stock" : "theme_palette"}`, "-I", dir]);
      releases.push({ tag, schema: schema(files[3].stdout), options: JSON.parse(files[3].stdout).config.palette.options });
    }
    if (!releases.length) t.diagnostic("the releases are not in this clone: the old screens are not compared");

    let n = 0;
    const goggles = (settings: string) => {
      const root = join(tmp, `goggles${n++}`), version = join(root, "vendor/tinkerglass/v");
      for (const d of [version, join(root, "data/tinkerglass/config"), join(root, "run"), join(root, "data/themes")]) mkdirSync(d, { recursive: true });
      symlinkSync("v", join(root, "vendor/tinkerglass/current"));
      const env = { ...process.env, TG_ROOT: root, TG_TEST_TGD: tgd };
      const install = (text: string) => writeFileSync(join(version, "settings"), text);
      install(settings);
      const conf = () => { try { return readFileSync(join(root, "data/tinkerglass/config/themes.conf"), "utf8"); } catch { return ""; } };
      const config = (...set: string[]) => {
        const r = spawnSync(tgd, ["config", set.length ? "set" : "get", "themes", ...set], { env, encoding: "utf8" });
        assert.equal(r.status, 0, r.stdout + r.stderr);
        return Object.fromEntries(r.stdout.trim().split("\n").map((l) => l.split("=")));
      };
      /** the screen at a start and at a change; both must agree */
      const screen = (program: string) => {
        const out = execFileSync(join(tmp, program), [], { env, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim().split("\n");
        assert.equal(out.length, 2);
        assert.equal(out[1].replace(/^change /, ""), out[0].replace(/^start /, ""), `${program}: start and change differ`);
        return out[0].replace(/^start /, "");
      };
      return { root, install, conf, config, screen };
    };
    const until = async (done: () => boolean) => { for (let i = 0; i < 200 && !done(); i++) await new Promise((r) => setTimeout(r, 10)); };
    const OWN = "console own menus own";

    const themes = contract.theme.names;
    const cases: [string, string[]][] = [["nothing saved", []]];
    for (const dark of ["1", "0"]) {
      cases.push([`Original, dark=${dark}`, ["palette=Original", `dark=${dark}`]]);
      for (const name of themes) cases.push([`${name}, dark=${dark}`, [`palette=${name}`, `dark=${dark}`]]);
    }
    for (const { tag, schema: old, options } of releases.length ? releases : [{ tag: "", schema: "", options: themes }]) {
      for (const [label, saved] of cases) {
        const what = `${tag || "this tree"}: ${label}`;
        const original = saved[0] === "palette=Original";
        const theme = saved[0]?.slice("palette=".length);
        if (theme && !original && !options.includes(theme)) continue;   // a theme that release did not have
        const g = goggles(tag ? old : now);
        if (theme === "Custom") writeFileSync(join(g.root, "data/themes/custom.conf"), "card=#123abc\naccent=#fedcba\n");
        if (saved.length) {
          if (tag) g.config(...saved);
          else writeFileSync(join(g.root, "data/tinkerglass/config/themes.conf"), saved.join("\n") + "\n");
        }
        const before = tag ? g.screen(`before-${tag}`) : undefined;
        if (before && original) assert.equal(before, OWN, what);
        const savedConf = g.conf();

        g.install(now);
        const after = g.screen("after");
        if (before) assert.equal(after, before, `${what}: the screen changed by the update`);
        if (original) {
          assert.equal(after, OWN, what);
          await until(() => g.conf().includes("dji_menus=0"));
          assert.deepEqual(g.config(), { palette: "Tinkerglass", dark: "1", dji_menus: "0" }, what);
          assert.match(g.conf(), /^palette=Original$/m, `${what}: the old choice stays for a rollback`);
        } else {
          await new Promise((r) => setTimeout(r, 30));
          assert.equal(g.conf(), savedConf, `${what}: nothing is written`);
          assert.deepEqual(g.config(), { palette: theme ?? "Tinkerglass", dark: saved[1]?.slice(5) ?? "1", dji_menus: "1" }, what);
        }
        assert.equal(g.screen("after"), after, `${what}: after a restart`);

        if (tag) {      // the release installed again
          g.install(old);
          assert.equal(g.screen(`before-${tag}`), before, `${what}: after a rollback`);
          g.install(now);
        }
        if (!original) continue;
        // moved by hand, the switch stays where it was put
        g.config("dji_menus=1");
        const colored = g.screen("after");
        assert.notEqual(colored, OWN, what);
        assert.equal(g.screen("after"), colored);
        await new Promise((r) => setTimeout(r, 30));
        assert.equal(g.config().dji_menus, "1", `${what}: moved back`);
        assert.match(colored, / menus ff050a0b/, `${what}: Tinkerglass' colors`);
      }
    }
    // the theme is no choice any more: asked for by name it is the default, and the switch is left alone
    const g = goggles(now);
    assert.deepEqual(g.config("palette=Ember", "dji_menus=1"), { palette: "Ember", dark: "1", dji_menus: "1" });
    assert.deepEqual(g.config("palette=Original"), { palette: "Tinkerglass", dark: "1", dji_menus: "1" });
    assert.ok(existsSync(tgd));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
