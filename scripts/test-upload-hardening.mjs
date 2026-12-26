// Issue #95: harden image uploads against extreme dimensions and partial writes.
// Pure-function/unit test of lib/uploads.ts::saveUploadedFile — fixtures are built with
// sharp into a throwaway temp dir (UPLOADS_DIR env override points the store there, so
// the repo's uploads/ is never touched). Re-execs itself under scripts/ts-register.mjs
// when the host node lacks native TypeScript type-stripping, mirroring
// scripts/test-storefront-playground.mjs.
//
// Covered:
//   1. tall panorama (400×4000) lands INSIDE the 1600×1600 bounding box (aspect kept)
//   2. small images are not enlarged; every accepted format (jpeg/png/webp/gif/avif) works
//   3. malformed bytes are rejected cleanly, leaving zero files behind
//   4. huge DECLARED pixel dimensions hit the sharp input-pixel limit before decode
//   5. simulated thumbnail failure leaves NO orphaned full file and no *.tmp debris
//   6. EXIF orientation (.rotate()) is still honoured (output stays transposed)
//   7. concurrent uploads all succeed and never exceed the internal concurrency gate
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = process.cwd();
let checks = 0;
const ok = (msg) => { checks++; console.log(`  ok ${msg}`); };

// ── re-exec under the TS register when this node can't strip types natively ──────────
if (!process.env.BS_TS_REGISTERED && !(process.features?.typescript)) {
  const self = fileURLToPath(import.meta.url);
  try {
    const out = execFileSync(process.execPath, ["--import", "./scripts/ts-register.mjs", self], {
      cwd: ROOT,
      encoding: "utf8",
      env: { ...process.env, BS_TS_REGISTERED: "1" },
    });
    process.stdout.write(out);
  } catch (e) {
    process.stdout.write(e.stdout ?? "");
    process.stderr.write(e.stderr ?? String(e));
    process.exit(1);
  }
  process.exit(0);
}

// ── environment: throwaway upload store + stub for the Next-only "server-only" import ──
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "upload-hardening-"));
const uploadsDir = path.join(tmpRoot, "uploads");
process.env.UPLOADS_DIR = uploadsDir;

// lib/uploads.ts does `import "server-only"` — a build-time alias Next provides, not a real
// dependency (not in package.json). Register a loader hook that answers that bare specifier
// with an empty module so the unit test can import the real source unmodified. Hooks run
// newest-registered-first, so this intercepts before/alongside scripts/ts-register.mjs.
const stubHook = path.join(tmpRoot, "server-only-stub-hook.mjs");
fs.writeFileSync(
  stubHook,
  `export async function resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") return { url: "virtual:server-only", format: "module", shortCircuit: true };
    return nextResolve(specifier, context);
  }
  export async function load(url, context, nextLoad) {
    if (url === "virtual:server-only") return { format: "module", source: "export default {};", shortCircuit: true };
    return nextLoad(url, context);
  }`,
);
register(pathToFileURL(stubHook).href);

const { saveUploadedFile, resolveUpload } = await import(
  new URL("../lib/uploads.ts", import.meta.url).href
);
const sharp = (await import("sharp")).default;

// ── fixture helpers ───────────────────────────────────────────────────────────────────
function gradientRaw(w, h) {
  const b = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      b[i] = (x * 7 + y) & 255;
      b[i + 1] = (x + y * 3) & 255;
      b[i + 2] = (x * 13 + y * 5) & 255;
    }
  }
  return b;
}
async function fixture(w, h, format = "jpeg") {
  const raw = gradientRaw(w, h);
  let pipe = sharp(raw, { raw: { width: w, height: h, channels: 3 } });
  if (format === "jpeg") pipe = pipe.jpeg({ quality: 90 });
  else if (format === "png") pipe = pipe.png();
  else if (format === "webp") pipe = pipe.webp();
  else if (format === "gif") pipe = pipe.gif();
  else if (format === "avif") pipe = pipe.avif({ quality: 50 });
  const buf = await pipe.toBuffer();
  assert.ok(buf.byteLength >= 1_000, `fixture ${w}×${h} ${format} must clear the 1KB floor`);
  return new File([buf], `f.${format}`, { type: `image/${format}` });
}

// Craft a well-formed-chunk PNG whose IHDR declares huge dimensions but carries truncated
// pixel data. sharp/vips reads the header first, so limitInputPixels fires BEFORE any big
// allocation — zero-cost decode-bomb fixture.
function craftedHugePng(declaredW, declaredH) {
  const crcTable = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c >>> 0;
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    let crc = 0xffffffff;
    for (const b of td) crc = crcTable[(crc ^ b) & 0xff] ^ (crc >>> 8);
    const cb = Buffer.alloc(4);
    cb.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
    return Buffer.concat([len, td, cb]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(declaredW, 0);
  ihdr.writeUInt32BE(declaredH, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type RGB
  // Pad the (fake) IDAT so the whole buffer clears lib/uploads.ts's 1KB floor — the pixel
  // limit must be what rejects it, not the size check.
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", ihdr),
    chunk("IDAT", Buffer.alloc(2048)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// Inject a minimal EXIF APP1 block with Orientation=6 (rotate 90° CW) right after SOI.
function withOrientation6(jpegBuf) {
  const tiff = Buffer.alloc(26);
  tiff.write("II", 0, "ascii");
  tiff.writeUInt16LE(42, 2);
  tiff.writeUInt32LE(8, 4); // IFD0 offset
  tiff.writeUInt16LE(1, 8); // one entry
  tiff.writeUInt16LE(0x0112, 10); // Orientation tag
  tiff.writeUInt16LE(3, 12); // SHORT
  tiff.writeUInt32LE(1, 14); // count
  tiff.writeUInt16LE(6, 18); // value: rotate 90° CW
  tiff.writeUInt32LE(0, 20); // no next IFD
  const exif = Buffer.concat([Buffer.from("Exif\0\0", "ascii"), tiff]);
  const app1 = Buffer.concat([
    Buffer.from([0xff, 0xe1]),
    (() => { const b = Buffer.alloc(2); b.writeUInt16BE(exif.length + 2); return b; })(),
    exif,
  ]);
  assert.equal(jpegBuf[0], 0xff);
  assert.equal(jpegBuf[1], 0xd8);
  return Buffer.concat([jpegBuf.subarray(0, 2), app1, jpegBuf.subarray(2)]);
}

function listAllFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else out.push(p);
    }
  };
  walk(dir);
  return out;
}

// Valid tiny buffer so prototype probes never construct a Sharp from garbage.
const PROBE_BUF = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#123456" } }).png().toBuffer();

try {
  // ── 1. tall panorama: bounding box binds BOTH dimensions ────────────────────────────
  {
    const res = await saveUploadedFile(await fixture(400, 4000), "hardening/pano");
    const full = resolveUpload(res.relPath);
    assert.ok(full, "resolveUpload must find the published full image");
    const m = await sharp(full).metadata();
    assert.ok(m.width <= 1600 && m.height <= 1600, `400×4000 panorama must fit 1600×1600 box, got ${m.width}×${m.height}`);
    // aspect ratio preserved: 400:4000 → 160:1600
    assert.equal(m.height, 1600, "tall side pinned to the 1600 bound");
    assert.equal(m.width, 160, "narrow side scaled proportionally");
    assert.equal(m.format, "webp");
    const thumb = full.replace(/\.webp$/, "-thumb.webp");
    assert.ok(fs.existsSync(thumb), "thumbnail must be published alongside the full image");
    const tm = await sharp(thumb).metadata();
    assert.ok(tm.width <= 480 && tm.height <= 480, `thumb within 480×480, got ${tm.width}×${tm.height}`);
    assert.equal(fs.statSync(full).size, res.bytes, "reported bytes match the published file");
    ok(`tall panorama 400×4000 → ${m.width}×${m.height} full + ${tm.width}×${tm.height} thumb`);
  }

  // ── 2. small images are not enlarged; all accepted formats survive ──────────────────
  {
    const res = await saveUploadedFile(await fixture(100, 80, "png"), "hardening/small");
    const m = await sharp(resolveUpload(res.relPath)).metadata();
    assert.equal(m.width, 100, "small image must not be upscaled");
    assert.equal(m.height, 80);
    ok("100×80 png passes through unenlarged");

    for (const format of ["jpeg", "webp", "gif", "avif"]) {
      const res = await saveUploadedFile(await fixture(640, 360, format), `hardening/formats/${format}`);
      const m = await sharp(resolveUpload(res.relPath)).metadata();
      assert.equal(m.format, "webp", `${format} source must still publish as webp`);
      assert.ok(m.width <= 1600 && m.height <= 1600);
      ok(`${format} → webp accepted`);
    }
  }

  // ── 3. malformed bytes: clean rejection, zero debris ────────────────────────────────
  {
    const junk = new File([Buffer.alloc(2048, 0x5a)], "junk.png", { type: "image/png" });
    await assert.rejects(() => saveUploadedFile(junk, "hardening/junk"), /Ongeldig|image/i);
    assert.deepEqual(listAllFiles(path.join(uploadsDir, "hardening", "junk")), [], "no files (not even temp) after malformed-byte rejection");
    ok("malformed bytes rejected cleanly — no orphaned or partial files");
  }

  // ── 4. huge DECLARED pixel dimensions hit the input-pixel limit ─────────────────────
  {
    const bomb = new File([craftedHugePng(30000, 30000)], "bomb.png", { type: "image/png" });
    await assert.rejects(() => saveUploadedFile(bomb, "hardening/bomb"), /pixel|limit/i);
    assert.deepEqual(listAllFiles(path.join(uploadsDir, "hardening", "bomb")), [], "decode-bomb rejection leaves nothing behind");
    ok("30000×30000 declared dimensions rejected by the input-pixel limit");
  }

  // ── 5. simulated thumbnail failure → NO orphaned full file ──────────────────────────
  {
    const proto = Object.getPrototypeOf(sharp(PROBE_BUF));
    const origResize = proto.resize;
    const origToBuffer = proto.toBuffer;
    const FAIL = Symbol("sim-thumb-fail");
    proto.resize = function (...args) {
      const opts = typeof args[0] === "object" ? args[0] : args[2];
      if (opts?.fit === "cover") this[FAIL] = true; // the thumbnail pipeline marker
      return origResize.apply(this, args);
    };
    proto.toBuffer = async function (...args) {
      if (this[FAIL]) throw new Error("simulated thumbnail failure");
      return origToBuffer.apply(this, args);
    };
    const tallFile = await fixture(400, 4000);
    try {
      await assert.rejects(
        () => saveUploadedFile(tallFile, "hardening/thumbfail"),
        /Thumbnail/i,
      );
    } finally {
      proto.resize = origResize;
      proto.toBuffer = origToBuffer;
    }
    assert.deepEqual(
      listAllFiles(path.join(uploadsDir, "hardening", "thumbfail")),
      [],
      "thumbnail failure must leave NO full image and no temp files behind",
    );
    ok("simulated thumbnail failure leaves zero orphaned/partial files");
  }

  // ── 6. EXIF orientation still honoured via .rotate() ────────────────────────────────
  {
    const libSrc = fs.readFileSync(new URL("../lib/uploads.ts", import.meta.url), "utf8");
    assert.match(libSrc, /\.rotate\(\)/, "pipeline must keep chaining .rotate() for EXIF orientation");

    const plain = await sharp(gradientRaw(320, 120), { raw: { width: 320, height: 120, channels: 3 } }).jpeg({ quality: 90 }).toBuffer();
    const oriented = withOrientation6(plain);
    assert.equal((await sharp(oriented).metadata()).orientation, 6, "fixture must actually carry Orientation=6");
    const res = await saveUploadedFile(new File([oriented], "rot.jpg", { type: "image/jpeg" }), "hardening/orient");
    const m = await sharp(resolveUpload(res.relPath)).metadata();
    // Landscape source rotated 90° → portrait output. Without .rotate() it would stay landscape.
    assert.ok(m.width < m.height, `orientation must be applied (portrait output), got ${m.width}×${m.height}`);
    assert.ok(m.width <= 1600 && m.height <= 1600);
    ok(`EXIF Orientation=6 honoured: landscape in → ${m.width}×${m.height} portrait out`);
  }

  // ── 7. concurrency: all succeed, gate caps simultaneous renders at 4 ────────────────
  {
    // Fixtures are built BEFORE the patch: their encodes must not count toward the peak.
    const files = [];
    for (let i = 0; i < 8; i++) files.push(await fixture(300, 300));
    const proto = Object.getPrototypeOf(sharp(PROBE_BUF));
    const origToBuffer = proto.toBuffer;
    let inRender = 0;
    let peak = 0;
    proto.toBuffer = async function (...args) {
      inRender++;
      peak = Math.max(peak, inRender);
      try {
        return await origToBuffer.apply(this, args);
      } finally {
        inRender--;
      }
    };
    try {
      const results = await Promise.all(
        files.map((f, i) => saveUploadedFile(f, `hardening/conc/${i}`)),
      );
      assert.equal(results.length, 8);
      for (const r of results) assert.ok(resolveUpload(r.relPath), "every concurrent upload published");
    } finally {
      proto.toBuffer = origToBuffer;
    }
    assert.ok(peak > 0 && peak <= 4, `concurrent renders peaked at ${peak} (gate allows ≤4)`);
    ok(`8 parallel uploads all succeeded; render concurrency peaked at ${peak} ≤ 4`);
  }

  console.log(`upload-hardening: all ${checks} checks passed (7 groups)`);
} finally {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
}