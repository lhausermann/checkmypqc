"""Rasterise iwa/public/icon.svg (rounded square + check mark) to PNG icons, no dependencies."""
import math, struct, sys, zlib

BLUE, WHITE = (0x24, 0x57, 0xC5), (255, 255, 255)
PTS = [(9, 16.5), (13.5, 21), (23, 11.5)]  # check-mark polyline, 32x32 units, stroke 3, round caps


def seg_dist(px, py, a, b):
    (ax, ay), (bx, by) = a, b
    dx, dy = bx - ax, by - ay
    t = max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - ax - t * dx, py - ay - t * dy)


def in_rrect(x, y, r=8, s=32):
    cx, cy = min(max(x, r), s - r), min(max(y, r), s - r)
    return 0 <= x <= s and 0 <= y <= s and math.hypot(x - cx, y - cy) <= r


def render(size, ss=4):
    rows = []
    for j in range(size):
        row = bytearray([0])
        for i in range(size):
            bg = ck = 0
            for sj in range(ss):
                for si in range(ss):
                    x = (i + (si + 0.5) / ss) * 32 / size
                    y = (j + (sj + 0.5) / ss) * 32 / size
                    if in_rrect(x, y):
                        bg += 1
                        if min(seg_dist(x, y, PTS[k], PTS[k + 1]) for k in range(2)) <= 1.5:
                            ck += 1
            n = ss * ss
            a = bg / n
            if bg:
                f = ck / bg
                rgb = [round(BLUE[c] * (1 - f) + WHITE[c] * f) for c in range(3)]
            else:
                rgb = [0, 0, 0]
            row += bytes(rgb + [round(a * 255)])
        rows.append(bytes(row))
    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(b"".join(rows), 9)) + chunk(b"IEND", b""))


if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "iwa/public"
    for s in (192, 512):
        open(f"{out}/icon-{s}.png", "wb").write(render(s))
        print(f"{out}/icon-{s}.png")
