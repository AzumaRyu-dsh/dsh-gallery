"""thumbs_py.py —— 用 Pillow 生成缩略图（一次进程处理一批，比 PowerShell 快很多、也轻很多）
用法: python thumbs_py.py <jobs.json>
jobs.json: [{"src":"...","dst":"...","maxEdge":480}, ...]
"""
import json
import sys


def main():
    if len(sys.argv) < 2:
        print("usage: thumbs_py.py <jobs.json>")
        return 2
    with open(sys.argv[1], "r", encoding="utf-8") as fh:
        jobs = json.load(fh)
    try:
        from PIL import Image
    except Exception as e:  # 没有 Pillow
        print("no-pillow", e)
        return 3
    ok = 0
    for j in jobs:
        try:
            src, dst = j["src"], j["dst"]
            edge = int(j.get("maxEdge") or 480)
            im = Image.open(src)
            try:
                # JPEG 可以让解码器直接按 1/2、1/4、1/8 缩小解码，省掉大部分 CPU
                if im.format == "JPEG":
                    im.draft("RGB", (edge, edge))
            except Exception:
                pass
            try:
                im.load()
            except Exception:
                pass
            w, h = im.size
            r = edge / max(w, h)
            if r < 1:
                im = im.resize((max(1, int(w * r)), max(1, int(h * r))), Image.LANCZOS)
            if im.mode in ("RGBA", "P", "LA"):
                bg = Image.new("RGB", im.size, (255, 255, 255))
                try:
                    bg.paste(im.convert("RGBA"), mask=im.convert("RGBA").split()[-1])
                    im = bg
                except Exception:
                    im = im.convert("RGB")
            else:
                im = im.convert("RGB")
            im.save(dst, "JPEG", quality=80)
            ok += 1
        except Exception as e:
            print("skip", j.get("src"), str(e)[:120])
    print("ok", ok, "/", len(jobs))
    return 0


if __name__ == "__main__":
    sys.exit(main())
