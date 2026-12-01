"""Generate the data of the demo site (docs/data, docs/vendor) from the simulated runs.

    python build.py [RUN_ID ...] [--sim PATH] [--sources N]

--sim is the folder holding the simulation's web package (default: the parent folder, or $DSS_SIM_DIR).

Per source, data/<run>/src/<sid>.bin holds the noiseless 2D model and the trace geometry; the noise is stored once per
run as float16 tiles (data/<run>/noise). static_api.js rebuilds each 2D strip as img = model + sigma * noise; the build
checks every rebuilt strip against the simulation's render.source_strips.
File: gzip(b"DSS1" | uint32 header length | header JSON | int32/uint8 arrays), codecs i4d1, i4d2, u1, q, qdiff.
"""
import argparse
import base64
import gzip
import io
import json
import math
import os
import shutil
import sys
import time
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE / "docs"
MARKER = ".dss_demo_build"
data = render = runs = CONFIGS = ROOT = None
SIM_MODULES = ("config", "data", "render", "runs")


def load_sim(folder):
    """Import the simulation's web package: the subfolder of folder that has config.py, data.py, render.py, runs.py."""
    global data, render, runs, CONFIGS, ROOT
    import importlib
    folder = Path(folder).resolve()
    pkgs = sorted(d for d in folder.iterdir() if d.is_dir() and all((d / f"{m}.py").exists() for m in SIM_MODULES)) \
        if folder.is_dir() else []
    if len(pkgs) != 1:
        raise SystemExit(f"{folder}: expected one subfolder with {', '.join(m + '.py' for m in SIM_MODULES)}, "
                         f"found {len(pkgs)}; give --sim or $DSS_SIM_DIR")
    sys.path.insert(0, str(folder))
    mod = {m: importlib.import_module(f"{pkgs[0].name}.{m}") for m in SIM_MODULES}
    data, render, runs = mod["data"], mod["render"], mod["runs"]
    CONFIGS, ROOT = mod["config"].CONFIGS, mod["config"].ROOT
HALF = 10
CMAP = "viridis"
BINS = (8, 4, 2, 1)
TILE_R, TILE_C = 32, 512
QSTEP = 1.0 / 400.0
INT32_MIN = -2 ** 31
TOL_IMG = QSTEP / 2 + 6.0 * 2.0 ** -11 + 1e-4



def clean(o):
    if isinstance(o, (float, np.floating)):
        return float(o) if math.isfinite(o) else None
    if isinstance(o, (np.integer,)):
        return int(o)
    if isinstance(o, (np.bool_,)):
        return bool(o)
    if isinstance(o, dict):
        return {k: clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [clean(v) for v in o]
    return o


def jdump(o):
    return json.dumps(clean(o), allow_nan=False, separators=(",", ":"))


def write_gz(path, raw):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(gzip.compress(raw, compresslevel=9, mtime=0))


def f32(b):
    return np.frombuffer(base64.b64decode(b), dtype=np.float32)


def check_int32(a, what):
    if a.size and (a.min() < INT32_MIN + 1 or a.max() > 2 ** 31 - 1):
        raise ValueError(f"{what}: value outside int32")
    return a.astype("<i4")


def ffill(v):
    """NaN -> the previous finite value (the first ones: the next finite value; all NaN: 0)."""
    v = np.array(v, dtype=float)
    ok = np.isfinite(v)
    if not ok.any():
        return np.zeros_like(v)
    idx = np.where(ok, np.arange(v.size), 0)
    np.maximum.accumulate(idx, out=idx)
    out = v[idx]
    first = np.argmax(ok)
    out[:first] = v[first]
    return out


class Blob:

    def __init__(self):
        self.buf = bytearray()

    def add(self, raw):
        off = len(self.buf)
        self.buf += raw
        self.buf += b"\0" * (-len(self.buf) % 4)
        return off

    def i4d1(self, ints):
        a = np.asarray(ints, dtype=np.int64)
        d = np.diff(a, prepend=0)
        return {"off": self.add(check_int32(d, "i4d1").tobytes()), "n": int(a.size), "codec": "i4d1"}

    def i4d2(self, values, scale):
        v = np.asarray(values, dtype=float)
        nan = ~np.isfinite(v)
        q = np.round(ffill(v) / scale).astype(np.int64)
        d = np.diff(q, prepend=0)
        d[2:] = np.diff(d[1:])
        e = {"off": self.add(check_int32(d, "i4d2").tobytes()), "n": int(v.size), "codec": "i4d2", "scale": scale}
        if nan.any():
            e["nan"] = self.add(nan.astype(np.uint8).tobytes())
        return e, np.where(nan, np.nan, q * scale)

    def u1(self, ints):
        a = np.asarray(ints)
        if a.size and (a.min() < 0 or a.max() > 255):
            raise ValueError("u1: value outside uint8")
        return {"off": self.add(a.astype(np.uint8).tobytes()), "n": int(a.size), "codec": "u1"}

    @staticmethod
    def _quant(img, sig):
        unit = QSTEP * sig[None, :]
        nan = ~np.isfinite(img)
        if np.any(~nan & ~np.isfinite(unit)):
            raise ValueError("finite strip pixel in a column without sigma")
        with np.errstate(invalid="ignore"):
            q = np.where(nan, 0, np.round(np.where(nan, 0.0, img) / np.where(nan, 1.0, unit))).astype(np.int64)
        q = check_int32(q, "q")
        q[nan] = INT32_MIN
        return q, np.where(nan, np.nan, q.astype(float) * unit)

    def shuffled(self, q):
        """int32 array stored as its 4 byte planes (lowest first): gzip packs small values much better."""
        return self.add(q.astype("<i4").view(np.uint8).reshape(-1, 4).T.copy().tobytes())

    def q(self, img, sig):
        """img (rows, cols) in steps of QSTEP * sig[col]; returns the entry, the decoded image and the integers."""
        q, dec = self._quant(img, sig)
        return {"off": self.shuffled(q), "n": int(q.size), "codec": "q", "shape": list(img.shape)}, dec, q

    def qdiff(self, img, sig, qref):
        """img quantised as in q, stored as qref - q (sparse when img is most of ref): same NaN pixels as ref."""
        q, dec = self._quant(img, sig)
        sent = q == INT32_MIN
        if not np.array_equal(sent, qref == INT32_MIN):
            raise ValueError("qdiff: NaN pixels differ from the reference")
        diff = check_int32(np.where(sent, 0, qref.astype(np.int64) - q), "qdiff")
        return {"off": self.shuffled(diff), "n": int(q.size), "codec": "qdiff", "shape": list(img.shape)}, dec


def sigma_scale(sig):
    m = np.nanmax(np.abs(sig)) if np.any(np.isfinite(sig)) else 1.0
    return 10.0 ** math.ceil(math.log10(m / 2 ** 30))



def strip_geometry(d, cfg, g, st):
    """Exact trace y per column of a strip, in render.source_strips' column order (wavelength blocks + gap columns)."""
    cols = render.trace_columns(cfg, g, np.arange(render.NPIX, dtype=float))
    ys, xs, dets = [], [], []
    blocks = sorted(cols.items(), key=lambda kv: kv[1][2].min())
    prev = None
    for n, (det, (xx, yc, lam)) in enumerate(blocks):
        o = np.argsort(lam)
        xx, yc, lam = xx[o], yc[o], lam[o]
        if n > 0:
            gap = render._gap_waves(prev, lam)
            ys.append(np.full(gap.size, np.nan)); xs.append(np.full(gap.size, -1)); dets.append(np.zeros(gap.size, int))
        ys.append(yc); xs.append(xx.astype(int)); dets.append(np.full(xx.size, det))
        prev = lam
    yc, xp, dt = np.concatenate(ys), np.concatenate(xs), np.concatenate(dets)
    if not (np.array_equal(xp, st["xpix"]) and np.array_equal(dt, st["det"])):
        raise ValueError(f"{cfg}: recomputed strip columns differ from render.source_strips")
    return yc


def near_rows(yc, dy):
    """render._sample's nearest row for rows yc + dy, and its split into y0 (per column) + dy + nb."""
    yy = yc[None, :] + dy[:, None]
    y0 = np.floor(yy)
    near = y0 + ((yy - y0) >= 0.5)
    base = np.floor(yc)
    nb = ((yc - base) >= 0.5).astype(int)
    return near, base, nb


def encode_source(d, sid, tiles_used):
    """Payload of /api/runs/<id>/source/<sid> -> (file bytes, the payload's verification numbers)."""
    strips = render.source_strips(d, sid, half=HALF)
    head = {"source_id": sid, "summary": d.summary_index.get(sid), "best": d.best_row(sid), "top": d.top_rows(sid),
            "rest_lines": render.rest_lines(extra=False), "configs": CONFIGS, "active": d.active,
            "second_order": d.second_order, "strips": []}
    blob = Blob()
    worst = {"img": 0.0, "others": 0.0, "spec1d": 0.0, "model1d": 0.0, "wave": 0.0}
    for st in strips:
        if not st["ok"]:
            head["strips"].append(st)
            continue
        cfg = st["cfg"]
        g = d.galaxies[cfg][d.gal_index[cfg][int(sid)]]
        dy = np.asarray(st["dy"], dtype=float)
        if not np.array_equal(dy, np.round(dy)):
            raise ValueError("non-integer dy")
        nr, nc = dy.size, st["n_cols"]
        img = f32(st["img"]).reshape(nr, nc).astype(float)
        others = f32(st["others"]).reshape(nr, nc).astype(float)
        sig0 = f32(st["sigma"]).astype(float)
        det = np.asarray(st["det"], dtype=int)
        xpix = np.asarray(st["xpix"], dtype=int)
        yc = strip_geometry(d, cfg, g, st)
        ytr = np.array([np.nan if v is None else v for v in st["ytrace"]], dtype=float)
        if not np.array_equal(np.isnan(ytr), np.isnan(yc)) or np.nanmax(np.abs(np.round(yc, 2) - ytr)) > 1e-9:
            raise ValueError(f"{cfg}: recomputed trace y differs from the payload's ytrace")

        e_sig, sig = blob.i4d2(sig0, sigma_scale(sig0))
        e_wave, wave = blob.i4d2(st["wave"], 1e-7)
        e_ytr, _ = blob.i4d2(ytr, 0.01)
        near, base, nb = near_rows(yc, dy)
        on = det > 0
        if not np.array_equal(near[:, on], base[None, on] + dy[:, None] + nb[None, on]):
            raise ValueError(f"{cfg}: nearest noise row is not y0 + dy + nb")
        base_i = np.where(on, base, 0).astype(np.int64)
        imgs = render.config_images(d, cfg)
        noise_exact = np.full((nr, nc), np.nan)
        noise = np.full((nr, nc), np.nan)
        for dd in (1, 2):
            m = det == dd
            if not m.any():
                continue
            rows = near[:, m].astype(int)
            fin = np.isfinite(img[:, m])
            if np.any(fin & ((rows < 0) | (rows >= render.NPIX))):
                raise ValueError(f"{cfg}: finite strip pixel on an off-chip noise row")
            xx = np.broadcast_to(xpix[m][None, :], rows.shape)
            ne, n16 = np.full(rows.shape, np.nan), np.full(rows.shape, np.nan)
            v = imgs.noise[dd][rows[fin], xx[fin]]
            ne[fin], n16[fin] = v.astype(float), v.astype(np.float16).astype(float)
            noise_exact[:, m], noise[:, m] = ne, n16
            tiles_used[(cfg, dd)].update(zip((rows[fin] // TILE_R).tolist(), (xx[fin] // TILE_C).tolist()))
        model0 = img - sig0[None, :] * noise_exact
        model0[~np.isfinite(img)] = np.nan
        e_model, model, qm = blob.q(model0, sig)
        e_oth, oth = blob.qdiff(others, sig, qm)

        arrays = {"wave": e_wave, "sigma": e_sig, "ytrace": e_ytr, "xpix": blob.i4d1(xpix), "det": blob.u1(det),
                  "y0": blob.i4d1(base_i), "nb": blob.u1(np.where(on, nb, 0)), "model": e_model, "others": e_oth}
        meta = {k: v for k, v in st.items() if k not in ("img", "others", "spec1d", "model1d", "err1d", "sigma", "wave", "xpix", "ytrace", "det")}
        meta["arrays"] = arrays
        head["strips"].append(meta)

        rec = np.where(np.isfinite(model), model + sig[None, :] * noise, np.nan)
        if not np.array_equal(np.isnan(rec), np.isnan(img)):
            raise ValueError(f"{cfg}: rebuilt strip NaN mask differs")
        sc = np.where(np.isfinite(sig), sig, 1.0)[None, :]
        fin = np.isfinite(img)
        worst["img"] = max(worst["img"], float(np.max(np.abs(rec - img)[fin] / np.broadcast_to(sc, img.shape)[fin], initial=0)))
        fo = np.isfinite(others)
        if not np.array_equal(np.isfinite(oth), fo):
            raise ValueError(f"{cfg}: others NaN mask differs")
        worst["others"] = max(worst["others"], float(np.max(np.abs(oth - others)[fo] / np.broadcast_to(sc, img.shape)[fo], initial=0)))
        rows1d = np.abs(dy) <= render.BOXCAR_HALF
        with np.errstate(invalid="ignore"):
            spec = np.where(np.all(np.isnan(rec[rows1d]), axis=0), np.nan, np.nansum(rec[rows1d], axis=0))
            m1d = np.where(np.all(np.isnan(model[rows1d]), axis=0), np.nan, np.nansum(model[rows1d], axis=0))
        n1d = np.count_nonzero(np.isfinite(rec[rows1d]), axis=0)
        err1d = np.where(n1d > 0, sig * np.sqrt(n1d), np.nan)
        for key, mine in (("spec1d", spec), ("model1d", m1d)):
            ref = f32(st[key]).astype(float)
            if not np.array_equal(np.isnan(ref), np.isnan(mine)):
                raise ValueError(f"{cfg}: {key} NaN mask differs")
            ok = np.isfinite(ref)
            worst[key] = max(worst[key], float(np.max(np.abs(mine - ref)[ok] / err1d[ok], initial=0)))
        ref_err = f32(st["err1d"]).astype(float)
        if not np.array_equal(np.isnan(ref_err), np.isnan(err1d)) or np.nanmax(np.abs(err1d - ref_err) / ref_err) > 1e-5:
            raise ValueError(f"{cfg}: err1d differs")
        worst["wave"] = max(worst["wave"], float(np.max(np.abs(wave - np.asarray(st["wave"])))))
    hj = jdump(head).encode()
    hj += b" " * (-len(hj) % 4)
    raw = b"DSS1" + np.uint32(len(hj)).astype("<u4").tobytes() + hj + bytes(blob.buf)
    return raw, worst



def sanitized_run(run):
    """The run record without local file paths."""
    keep = {k: run.get(k) for k in ("id", "name", "kind", "created", "status", "stage", "times", "params")}
    keep["error"] = None
    keep["sim"] = {"identifier": run["sim"]["identifier"]}
    keep["solve"] = {"best": Path(run["solve"]["best"]).name} if run.get("solve") and run["solve"].get("best") else None
    return keep


def build_run(rid, out, n_sources=None):
    t0 = time.time()
    run = runs.load(rid)
    if run is None:
        raise SystemExit(f"run {rid} not found in {runs.run_dir(rid).parent}")
    if run.get("kind") == "real":
        raise SystemExit(f"run {rid} is observed data (kind 'real'): not exported to the static site")
    if not run.get("sim"):
        raise SystemExit(f"run {rid} has no simulation output")
    d = data.get(rid)
    d.add_contamination(runs.run_dir(rid) / "cache")
    rdir = out / rid
    rdir.mkdir(parents=True)
    print(f"[{rid}] {len(d.summary)} sources, configs {d.active}", flush=True)

    write_gz(rdir / "sources.json.gz", jdump({"stats": d.stats(), "sources": d.summary}).encode())
    from astropy.table import Table
    t = Table()
    for k in (d.summary[0] if d.summary else []):
        if k == "fluxes":
            for n, nm in enumerate(data.LINE_ORDER):
                t[f"flux_{nm}"] = [np.nan if r[k] is None or r[k][n] is None else r[k][n] for r in d.summary]
        else:
            t[k] = [r[k] for r in d.summary]
    buf = io.StringIO()
    t.write(buf, format="ascii.csv")
    (rdir / "sources.csv").write_text(buf.getvalue())

    for cfg in d.active:
        for det in (1, 2):
            ov = render.detector_overlay(d, cfg, det)
            ov["stretch"] = render.detector_stretch(d, cfg, det)
            write_gz(rdir / "overlay" / f"{cfg}_{det}.json.gz", jdump(ov).encode())
    from PIL import Image
    for cfg in d.active:
        for view in render.VIEWS:
            for det in (1, 2):
                for b in BINS:
                    p = rdir / "det" / f"{cfg}_{det}_{view}_b{b}.png"
                    render.detector_png(d, cfg, det, p, CMAP, b, view)
                    with Image.open(p) as im:
                        im.load()
                        im.save(p, format="PNG", optimize=True)
        print(f"[{rid}] {cfg}: overlay + PNGs ({time.time() - t0:.0f} s)", flush=True)

    sids = [r["source_id"] for r in d.summary]
    if n_sources is not None:
        sids = sids[:n_sources]
    tiles_used = {(cfg, det): set() for cfg in d.active for det in (1, 2)}
    worst = {}
    for n, sid in enumerate(sids):
        raw, w = encode_source(d, sid, tiles_used)
        write_gz(rdir / "src" / f"{sid}.bin", raw)
        for k, v in w.items():
            worst[k] = max(worst.get(k, 0.0), v)
        if (n + 1) % 200 == 0 or n + 1 == len(sids):
            print(f"[{rid}] sources {n + 1}/{len(sids)} ({time.time() - t0:.0f} s)", flush=True)
    print(f"[{rid}] rebuilt vs render.source_strips, max |error|: img {worst.get('img', 0):.4f} sigma_pix, "
          f"others {worst.get('others', 0):.4f} sigma_pix, spec1d {worst.get('spec1d', 0):.4f} err1d, "
          f"model1d {worst.get('model1d', 0):.4f} err1d, wave {worst.get('wave', 0):.1e} um", flush=True)
    if worst.get("img", 0) > TOL_IMG or worst.get("others", 0) > QSTEP / 2 + 1e-4:
        raise SystemExit(f"[{rid}] rebuilt strips exceed the quantisation tolerance")

    n_t = 0
    for (cfg, det), used in tiles_used.items():
        noise = render.config_images(d, cfg).noise[det]
        for ty, tx in sorted(used):
            tile = noise[ty * TILE_R:(ty + 1) * TILE_R, tx * TILE_C:(tx + 1) * TILE_C].astype("<f2")
            write_gz(rdir / "noise" / f"{cfg}_{det}" / f"{ty}_{tx}.bin", tile.tobytes())
            n_t += 1
    print(f"[{rid}] {n_t} noise tiles ({time.time() - t0:.0f} s)", flush=True)

    rec = sanitized_run(run)
    rec["static"] = {"tile": [TILE_R, TILE_C], "qstep": QSTEP, "half": HALF, "boxcar_half": render.BOXCAR_HALF,
                     "npix": render.NPIX, "cmap": CMAP, "bins": list(BINS), "views": list(render.VIEWS),
                     "sources": None if n_sources is None else sids}
    return rec



def write_msa_flags(data_dir):
    flags = np.loadtxt(ROOT / "hmpt" / "esa_msa_map_APT_2025.5.3_v2.dat", dtype=np.uint8).reshape(4, 171, 365)
    write_gz(data_dir / "msa_flags.json.gz",
             jdump({"shape": [4, 171, 365], "flags": base64.b64encode(flags.tobytes()).decode("ascii")}).encode())


def write_vendor(root):
    import plotly
    (root / "vendor").mkdir(exist_ok=True)
    shutil.copy2(Path(plotly.__file__).parent / "package_data" / "plotly.min.js", root / "vendor" / "plotly.min.js")
    (root / ".nojekyll").write_text("")


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("runs", nargs="*", help="run ids (default: every simulated run with output)")
    ap.add_argument("--sim", type=Path, default=Path(os.environ.get("DSS_SIM_DIR", HERE.parent)),
                    help="folder holding the simulation's web package (default: $DSS_SIM_DIR, else the parent folder)")
    ap.add_argument("--out", type=Path, default=OUT, help=f"site root (default {OUT.name}/)")
    ap.add_argument("--sources", type=int, default=None, help="export only the first N sources of each run (a quick test)")
    a = ap.parse_args()
    load_sim(a.sim)
    root = a.out.resolve()
    final, tmp = root / "data", root / "data.tmp"
    if final.exists() and not (final / MARKER).exists() and any(final.iterdir()):
        raise SystemExit(f"{final} exists and was not made by this script: not touching it")
    if tmp.exists():
        if not (tmp / MARKER).exists():
            raise SystemExit(f"{tmp} exists and was not made by this script: not touching it")
        shutil.rmtree(tmp)
    ids = a.runs or [r["id"] for r in runs.list_runs() if r.get("kind") != "real" and r.get("sim")]
    if not ids:
        raise SystemExit("no simulated runs to export")
    tmp.mkdir(parents=True)
    (tmp / MARKER).write_text("")
    write_msa_flags(tmp)
    recs = [build_run(rid, tmp, a.sources) for rid in ids]
    (tmp / "runs.json").write_text(jdump({"runs": recs}))
    if final.exists():
        shutil.rmtree(final)
    tmp.rename(final)
    write_vendor(root)
    size = sum(p.stat().st_size for p in final.rglob("*") if p.is_file())
    print(f"done: {final}  ({size / 1e6:.0f} MB)")


if __name__ == "__main__":
    main()
