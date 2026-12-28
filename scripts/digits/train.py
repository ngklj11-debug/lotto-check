"""숫자 판별기를 학습해 src/scan/digitModel.ts를 만든다: python3 scripts/digits/train.py <학습.bin>  (numpy 필요)"""

import base64
import pathlib
import numpy as np, time, sys

d = np.fromfile(sys.argv[1], np.uint8).reshape(-1, 321)
X = d[:, 1:].astype(np.float32) / 255
Y = d[:, 0].astype(int)
r = np.random.default_rng(1)
H = 96
# 글꼴 단위로 검증을 나눈다(순서대로 저장됨)
n = len(X)
blk = np.arange(n) // 520
val = blk % 10 == 0


def init(a, b):
    return (r.normal(0, np.sqrt(2 / a), (a, b))).astype(np.float32)


P = [init(320, H), np.zeros(H, np.float32), init(H, 48), np.zeros(48, np.float32), init(48, 10), np.zeros(10, np.float32)]
m = [np.zeros_like(p) for p in P]
v = [np.zeros_like(p) for p in P]
t = 0


def fwd(x):
    a = np.maximum(0, x @ P[0] + P[1])
    b = np.maximum(0, a @ P[2] + P[3])
    z = b @ P[4] + P[5]
    z = z - z.max(1, keepdims=True)
    e = np.exp(z)
    return a, b, e / e.sum(1, keepdims=True)


tr = np.flatnonzero(~val)
E = 45
B = 256
st = time.time()


# 상하좌우 1픽셀 이동 증강
def shift(x):
    g = x.reshape(-1, 20, 16)
    o = np.zeros_like(g)
    dx = r.integers(-1, 2)
    dy = r.integers(-1, 2)
    o[:, max(0, dy) : 20 + min(0, dy), max(0, dx) : 16 + min(0, dx)] = g[:, max(0, -dy) : 20 + min(0, -dy), max(0, -dx) : 16 + min(0, -dx)]
    return o.reshape(-1, 320)


for ep in range(E):
    r.shuffle(tr)
    lr = 0.0015 * 0.5 * (1 + np.cos(np.pi * ep / E)) + 1e-5
    for i in range(0, len(tr), B):
        k = tr[i : i + B]
        x = shift(X[k])
        y = Y[k]
        a, b, p = fwd(x)
        g = p.copy()
        g[np.arange(len(k)), y] -= 1
        g /= len(k)
        # 라벨 스무딩 없이 약한 L2
        gb = (g @ P[4].T) * (b > 0)
        ga = (gb @ P[2].T) * (a > 0)
        G = [x.T @ ga, ga.sum(0), a.T @ gb, gb.sum(0), b.T @ g, g.sum(0)]
        t += 1
        for j in range(6):
            if j % 2 == 0:
                G[j] = G[j] + 3e-5 * P[j]
            m[j] = 0.9 * m[j] + 0.1 * G[j]
            v[j] = 0.999 * v[j] + 0.001 * G[j] ** 2
            P[j] -= (lr * (m[j] / (1 - 0.9**t)) / (np.sqrt(v[j] / (1 - 0.999**t)) + 1e-8)).astype(np.float32)
    if ep % 5 == 4 or ep == E - 1:
        p = fwd(X[val])[2]
        q = p.argmax(1)
        c = p.max(1)
        yv = Y[val]
        print(
            ep,
            round((q == yv).mean(), 4),
            "conf>.98",
            round((c > 0.98).mean(), 3),
            "err",
            round((q != yv)[c > 0.98].mean(), 5),
            round(time.time() - st),
            flush=True,
        )

# 8비트 정수로 줄여 저장한다
b = bytearray()
sc = []
for p in P:
    s = float(np.abs(p).max() / 127)
    sc.append(float(f"{s:.6g}"))
    b += np.clip(np.round(p / sc[-1]), -127, 127).astype(np.int8).tobytes()
(pathlib.Path(__file__).parents[2] / "src/scan/digitModel.ts").write_text(
    f"""/** 숫자 판별기의 가중치. scripts/digits로 학습해 만든 파일이므로 직접 고치지 않는다 */
export const LAYERS = [320, 96, 48, 10];
export const SCALES = {sc};
export const WEIGHTS =
  '{base64.b64encode(bytes(b)).decode()}';
"""
)
