#!/usr/bin/env python3
"""Convert a raw screen capture into the size the Chrome Web Store accepts.

The store only takes 1280x800 or 640x400 PNG/JPEG and rejects anything else at
upload time. A Retina capture is twice those dimensions, so it never goes through
as-is.

usage:
    python3 scripts/make-screenshot.py raw.png store/screenshots/01-feed.png
    python3 scripts/make-screenshot.py raw.png out.png --crop-top 0.05
    python3 scripts/make-screenshot.py raw.png out.png --size 640x400
    python3 scripts/make-screenshot.py raw.png out.png --mask 88,735,135,58

--crop-top trims browser chrome (the URL bar and tabs) off the top. Values below 1
are read as a fraction of the height, values of 1 or more as pixels.
"""

import argparse
import sys

from PIL import Image

TARGET_RATIO_W, TARGET_RATIO_H = 1280, 800


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('src')
    ap.add_argument('dst')
    ap.add_argument('--crop-top', type=float, default=0.0,
                    help='trim off the top; <1 is a fraction of height, >=1 is pixels')
    ap.add_argument('--crop-bottom', type=float, default=0.0,
                    help='trim off the bottom, same units as --crop-top')
    ap.add_argument('--size', default='1280x800', choices=['1280x800', '640x400'])
    ap.add_argument('--mask', action='append', default=[], metavar='X,Y,W,H',
                    help='pixelate a rectangle, e.g. to hide an account name. '
                         'Coordinates are in the output size. Repeatable')
    ap.add_argument('--mask-block', type=int, default=10, help='mosaic block size')
    args = ap.parse_args()

    im = Image.open(args.src).convert('RGB')
    w, h = im.size
    print(f'in : {w}x{h}')

    def px(v):
        return int(round(h * v)) if 0 < v < 1 else int(round(v))

    top = px(args.crop_top)
    bottom = h - px(args.crop_bottom)
    if top or bottom != h:
        im = im.crop((0, top, w, bottom))
        w, h = im.size
        print(f'crop: {w}x{h} (top {top}px)')

    # Crop to 16:10 from the centre first, then scale. Scaling first would distort.
    target = TARGET_RATIO_W / TARGET_RATIO_H
    if w / h > target:
        new_w = int(round(h * target))
        left = (w - new_w) // 2
        im = im.crop((left, 0, left + new_w, h))
    else:
        new_h = int(round(w / target))
        im = im.crop((0, 0, w, new_h))

    out_w, out_h = (int(x) for x in args.size.split('x'))
    im = im.resize((out_w, out_h), Image.LANCZOS)

    # Mask after the downscale. Masking first lets the resize average the mosaic
    # back into something legible.
    for spec in args.mask:
        x, y, mw, mh = (int(v) for v in spec.split(','))
        box = (x, y, x + mw, y + mh)
        patch = im.crop(box)
        b = max(2, args.mask_block)
        patch = patch.resize((max(1, mw // b), max(1, mh // b)), Image.BOX)
        im.paste(patch.resize((mw, mh), Image.NEAREST), box)
        print(f'mask: {spec}')

    im.save(args.dst, 'PNG', optimize=True)
    print(f'out: {out_w}x{out_h} -> {args.dst}')


if __name__ == '__main__':
    sys.exit(main())
