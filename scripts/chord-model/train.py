# /// script
# requires-python = ">=3.10"
# dependencies = ["numpy>=2"]
# ///
"""Trains the small chord model and writes src/lib/chord-weights.ts.

    uv run scripts/chord-model/train.py <prefix from features.ts> [--out FILE]
        [--hold-out 2] [--hidden 128] [--epochs 25] [--nets 3]

One network looks at the sound from each of the twelve possible roots in turn,
so it learns what a minor seventh is once, not twelve times. --hold-out keeps
one GuitarSet player out of the training and scores on that player.

The same training with another seed gives a net that is up to five points better
or worse. So --nets of them are trained and their answers averaged. Written out,
that is simply one wider net.
"""
import argparse, base64, glob, json, re
import numpy as np

TYPES = ["maj", "min", "7", "5", "sus2", "sus4", "6", "m6", "maj7", "m7", "dim", "aug",
         "add9", "9", "m9", "maj9", "m7b5", "dim7", "mMaj7", "11", "13"]
T = len(TYPES)
a = argparse.ArgumentParser()
a.add_argument("prefix"); a.add_argument("--out"); a.add_argument("--hold-out", type=int)
a.add_argument("--hidden", type=int, default=128); a.add_argument("--epochs", type=int, default=25)
a.add_argument("--decay", type=float, default=1e-4); a.add_argument("--noise", type=float, default=0.06)
a.add_argument("--floor", type=float, default=4000); a.add_argument("--trust", type=float, default=700); a.add_argument("--seed", type=int, default=1); a.add_argument("--nets", type=int, default=3)
a.add_argument("--lr", type=float, default=1e-2); a.add_argument("--balance", type=float, default=0.7); a.add_argument("--dump")
o = a.parse_args()
rng = np.random.default_rng(o.seed)

X, M = [], []
for f in sorted(glob.glob(o.prefix + ".*.json")):
    m = json.load(open(f)); M += m
    X.append(np.fromfile(f[:-5] + ".f32", np.float32).reshape(len(m), 12, -1))
X = np.concatenate(X); N, _, F = X.shape
kind = np.array([m["type"] for m in M]); root = np.array([m["root"] for m in M])
real = np.array(["_mix_" not in m["file"] for m in M])
player = np.array([int(re.search(r"_(\d+)\.wav", m["file"])[1]) // 1000 if "_guitar_mic_" in m["file"] else -1 for m in M])
y = np.array([12 * T if k == "none" else r * T + TYPES.index(k) for k, r in zip(kind, root)])
bass = np.array([m["bass"] for m in M])
mixed = np.array(["_mix_" in m["file"] for m in M])
take = np.array([int(re.search(r"_(\d+)\.wav", m["file"])[1]) for m in M])
testing = o.hold_out is not None
held_mix = mixed & (take % 5 == 0) & testing
held = ((player == o.hold_out) & testing) | held_mix
train = np.flatnonzero(~held)

# Every type gets a say, common ones more than rare ones. Within a type, real
# recordings count for more than mixed ones, as far as there are any.
w = np.zeros(N, np.float32)
for k in np.unique(kind[train]):
    rows = train[kind[train] == k]
    r, x = rows[real[rows]], rows[~real[rows]]
    total = (len(r) + o.floor) ** o.balance
    share = 1.0 if not len(x) else min(0.75, len(r) / (len(r) + o.trust))
    if len(r): w[r] = total * share / len(r)
    if len(x): w[x] = total * (1 - share) / len(x)
w /= w[train].mean()
# A chord on another bass than its root is rare, and matters as much.
wb = np.where(bass == root, 0.4, 2.0).astype(np.float32)

turn = (np.arange(12)[:, None] + np.arange(12)[None, :]) % 12  # turn[root, step] = pitch class
views = lambda x: x[:, turn].reshape(len(x), 12, 12 * F)

def forward(x):
    v = views(x); h = np.maximum(0, v @ P["W1"] + P["b1"]); z = h @ P["W2"] + P["b2"]
    logits = np.concatenate([z[:, :, :T].reshape(len(x), -1), z[:, :, T].sum(1, keepdims=True) / 3], 1)
    soft = lambda l: (lambda e: e / e.sum(1, keepdims=True))(np.exp(l - l.max(1, keepdims=True)))
    return v, h, soft(logits), soft(z[:, :, T + 1])

H = o.hidden
print(f"{len(train)} of {N} rows for training", flush=True)
nets = []
for net in range(o.nets):
    rng = np.random.default_rng(o.seed + net)
    P = {"W1": rng.normal(0, 0.1, (12 * F, H)), "b1": np.zeros(H), "W2": rng.normal(0, 0.1, (H, T + 2)), "b2": np.zeros(T + 2)}
    P = {k: v.astype(np.float32) for k, v in P.items()}
    m1 = {k: np.zeros_like(v) for k, v in P.items()}; m2 = {k: np.zeros_like(v) for k, v in P.items()}
    step, B = 0, 256
    total = o.epochs * (len(train) // B)
    for epoch in range(o.epochs):
        loss = 0.0
        order = rng.permutation(train)
        for i in range(len(train) // B):
            b = order[i * B:(i + 1) * B]; x = X[b]
            x = np.clip(x + rng.normal(0, o.noise, x.shape).astype(np.float32) * (x > 0), 0, 1.2)
            v, h, p, pb = forward(x)
            q = p[np.arange(B), y[b]]; loss += float(-(w[b] * np.log(q + 1e-9)).mean())
            g = p * 1.0; g[np.arange(B), y[b]] -= 1; g *= w[b, None] / B
            has = bass[b] >= 0; gb = pb * has[:, None]; gb[has, bass[b][has]] -= 1; gb *= wb[b, None] / B
            gz = np.empty((B, 12, T + 2), np.float32); gz[:, :, T + 1] = gb; gz[:, :, :T] = g[:, :-1].reshape(B, 12, T); gz[:, :, T] = g[:, -1:] / 3
            gh = (gz @ P["W2"].T) * (h > 0)
            G = {"W2": h.reshape(-1, H).T @ gz.reshape(-1, T + 2), "b2": gz.sum((0, 1)),
                 "W1": v.reshape(-1, 12 * F).T @ gh.reshape(-1, H), "b1": gh.sum((0, 1))}
            step += 1; lr = o.lr * 0.5 * (1 + np.cos(np.pi * step / total))
            for k in P:
                m1[k] = 0.9 * m1[k] + 0.1 * G[k]; m2[k] = 0.999 * m2[k] + 0.001 * G[k] ** 2
                P[k] -= (lr * (m1[k] / (1 - 0.9 ** step) / (np.sqrt(m2[k] / (1 - 0.999 ** step)) + 1e-8) + lr * o.decay * 100 * P[k])).astype(np.float32)
        print(f"net {net + 1} epoch {epoch + 1} loss {loss / i:.3f}", flush=True)
    nets.append(P)
P = {"W1": np.concatenate([n["W1"] for n in nets], 1), "b1": np.concatenate([n["b1"] for n in nets]),
     "W2": np.concatenate([n["W2"] for n in nets]) / o.nets, "b2": sum(n["b2"] for n in nets) / o.nets}
H *= o.nets

THS = (0.0, 0.3, 0.4, 0.5, 0.6)
def report(rows, title):
    """Per file: the mean of all moments, then the best name if it is likely enough."""
    parts = [forward(X[rows[i:i + 2000]])[2:] for i in range(0, len(rows), 2000)]
    p, pb = (np.concatenate([q[j] for q in parts]) for j in (0, 1))
    files = {}
    for r, q, qb in zip(rows, p, pb): files.setdefault((M[r]["file"], M[r]["phone"]), []).append((r, q, qb))
    out = {}; slash = {}
    for (f, phone), items in files.items():
        q = np.exp(np.mean([np.log(i[1] + 1e-9) for i in items], 0)); q /= q.sum(); best = int(q.argmax()); truth = y[items[0][0]]
        k = kind[items[0][0]]
        if k != "none" and best // T == root[items[0][0]]:  # root right: is the bass?
            qb = np.exp(np.mean([np.log(i[2] + 1e-9) for i in items], 0)); qb /= qb.sum()
            rt, bs = root[items[0][0]], bass[items[0][0]]
            for th in (0.5, 0.6, 0.7, 0.8):
                said = int(qb.argmax()) if qb.max() >= th else rt
                c = slash.setdefault(th, [0, 0, 0, 0]); c[0 if bs != rt else 2] += said == bs; c[1 if bs != rt else 3] += 1
        for g in {k, "~basic" if k in ("maj", "min", "7") else "~none" if k == "none" else "~other"}:
            for th in THS:
                c = out.setdefault((g + (" phone" if phone else ""), th), [0, 0, 0])
                shown = best != 12 * T and q[best] >= th
                ok = best == truth if truth != 12 * T else False
                c[2 if not shown else 0 if ok else 1] += 1
    print(title)
    print("  bass, root right:", " | ".join(f"{t}: other bass {c[0]}/{c[1]}, root bass {c[2]}/{c[3]}" for t, c in slash.items()))
    for g in sorted({k[0] for k in out}):
        print(f"  {g:14}{sum(out[g, THS[0]]):5}", " | ".join(
            f"{th}: {100 * c[0] / sum(c):3.0f}/{100 * c[1] / sum(c):3.0f} ({100 * c[0] / max(1, c[0] + c[1]):3.0f})"
            for th in THS for c in [out[g, th]]))

if testing: 
    report(np.flatnonzero(player == o.hold_out), f"player {o.hold_out}, not trained on")
    print("MIX"); report(np.flatnonzero(held_mix), "mixed chords, not trained on")
if o.out:
    # One byte per weight. The rounding changes no answer that matters, and the
    # whole model stays under 60 kB.
    def pack(v):
        scale = float(np.abs(v).max()) / 127
        return f'{{ scale: {scale:.8g}, bytes: "{base64.b64encode(np.round(v / scale).astype(np.int8).tobytes()).decode()}" }}'
    with open(o.out, "w") as f:
        f.write("// Written by scripts/chord-model/train.py. Do not edit by hand.\n\n")
        f.write("export const HIDDEN = %d;\nexport const CHORD_TYPES = %s as const;\n" % (H, json.dumps(TYPES)))
        for k, v in P.items(): f.write(f"export const {k} = {pack(v)};\n")
if o.dump:  # a few rows and answers, to test the TypeScript side against
    rows = rng.choice(train, 20); json.dump({"x": X[rows].reshape(20, -1).tolist(), "p": forward(X[rows])[2].tolist(), "bass": forward(X[rows])[3].tolist()}, open(o.dump, "w"))
