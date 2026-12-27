"""对照低空图与录像开头的地表，找首次播放最接近的帧。只读取素材。"""
import argparse
import json
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image

IMAGES = Path(__file__).resolve().parents[3] / "img" / "voyage"
STARS = "earth moon mars jupiter saturn uranus neptune pluto".split()


def compare(name, folder):
    with Image.open(folder / (name + "-l.webp")) as src:
        image = np.asarray(src.convert("RGBA").resize((640, 288)))
    # 天空在录像里，静态图的天空则透明。只统计两者共有的地表。
    mask = image[:, :, 3] > 220
    if not np.any(mask):
        raise ValueError(name + " 没有可比较的地表")
    rgb = image[:, :, :3][mask].astype(np.int16)
    frames = subprocess.check_output([
        "ffmpeg", "-v", "error", "-threads", "1", "-i", str(IMAGES / (name + "-l.webm")),
        "-vf", "scale=640:288", "-frames:v", "32", "-pix_fmt", "rgb24", "-f", "rawvideo", "-"
    ])
    data = np.frombuffer(frames, dtype=np.uint8).reshape(32, 288, 640, 3)
    errors = [np.mean(np.abs(frame[mask] - rgb)) for frame in data]
    index = int(np.argmin(errors))
    print(f"{name}: {errors[0]:.2f} → {errors[index]:.2f} (frame {index})")
    return index


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--images", type=Path, default=IMAGES)
    args = cli.parse_args()
    print(json.dumps({star: compare(star, args.images) for star in STARS}))
