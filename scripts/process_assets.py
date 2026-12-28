import json
import os
import sys
from collections import deque
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW_DIR = os.path.join(ROOT, "assets", "raw_pixar")
if "--src" in sys.argv:
    idx = sys.argv.index("--src")
    if idx + 1 < len(sys.argv):
        RAW_DIR = os.path.abspath(sys.argv[idx + 1])

DEITIES_OUT = os.path.join(ROOT, "assets", "deities")
SCENE_OUT = os.path.join(ROOT, "assets", "scene")
LAYOUT_PATH = os.path.join(SCENE_OUT, "layout.json")
TRAY_ICON_PATH = os.path.join(ROOT, "assets", "tray-icon.png")
TRAY_ICO_PATH = os.path.join(ROOT, "assets", "tray-icon.ico")

DEITY_IDS = ["caishen", "mazu", "jackma", "bezos", "liangwenfeng", "gpt", "claude"]


def find_raw_file(stem: str) -> str:
    for ext in (".png", ".jpeg", ".jpg", ".webp"):
        p = os.path.join(RAW_DIR, f"{stem}{ext}")
        if os.path.exists(p):
            return p
    raise FileNotFoundError(f"Missing raw asset in {RAW_DIR}: {stem}.*")


def _bfs_from_mask(seed_mask: np.ndarray, allowed_mask: np.ndarray) -> np.ndarray:
    h, w = allowed_mask.shape
    visited = seed_mask & allowed_mask
    ys, xs = np.where(visited)
    q = deque(zip(ys.tolist(), xs.tolist()))
    while q:
        cy, cx = q.popleft()
        if cy > 0 and not visited[cy - 1, cx] and allowed_mask[cy - 1, cx]:
            visited[cy - 1, cx] = True
            q.append((cy - 1, cx))
        if cy + 1 < h and not visited[cy + 1, cx] and allowed_mask[cy + 1, cx]:
            visited[cy + 1, cx] = True
            q.append((cy + 1, cx))
        if cx > 0 and not visited[cy, cx - 1] and allowed_mask[cy, cx - 1]:
            visited[cy, cx - 1] = True
            q.append((cy, cx - 1))
        if cx + 1 < w and not visited[cy, cx + 1] and allowed_mask[cy, cx + 1]:
            visited[cy, cx + 1] = True
            q.append((cy, cx + 1))
    return visited


def _connected_components(mask: np.ndarray):
    h, w = mask.shape
    visited = np.zeros_like(mask, dtype=bool)
    comps = []
    ys_all, xs_all = np.where(mask)
    for sy, sx in zip(ys_all.tolist(), xs_all.tolist()):
        if visited[sy, sx]:
            continue
        q = deque([(sy, sx)])
        visited[sy, sx] = True
        cys, cxs = [sy], [sx]
        while q:
            cy, cx = q.popleft()
            if cy > 0 and not visited[cy - 1, cx] and mask[cy - 1, cx]:
                visited[cy - 1, cx] = True
                q.append((cy - 1, cx))
                cys.append(cy - 1)
                cxs.append(cx)
            if cy + 1 < h and not visited[cy + 1, cx] and mask[cy + 1, cx]:
                visited[cy + 1, cx] = True
                q.append((cy + 1, cx))
                cys.append(cy + 1)
                cxs.append(cx)
            if cx > 0 and not visited[cy, cx - 1] and mask[cy, cx - 1]:
                visited[cy, cx - 1] = True
                q.append((cy, cx - 1))
                cys.append(cy)
                cxs.append(cx - 1)
            if cx + 1 < w and not visited[cy, cx + 1] and mask[cy, cx + 1]:
                visited[cy, cx + 1] = True
                q.append((cy, cx + 1))
                cys.append(cy)
                cxs.append(cx + 1)
        ay, ax = np.array(cys), np.array(cxs)
        comps.append((len(cys), (int(ay.min()), int(ax.min()), int(ay.max()), int(ax.max())), ay, ax))
    return comps


def bleed_alpha_rgb(rgba_arr: np.ndarray, iterations: int = 5) -> np.ndarray:
    """
    Iteratively dilate RGB values from valid pixels (alpha > 16) outward into neighboring
    transparent (alpha == 0) pixels so Lanczos resampling NEVER bleeds white halos back
    onto cutout contours on dark or gray wallpapers.
    """
    out = rgba_arr.copy()
    rgb = out[:, :, :3].astype(np.float32)
    alpha = out[:, :, 3]
    valid = alpha > 16

    for _ in range(iterations):
        sum_rgb = np.zeros_like(rgb)
        cnt = np.zeros(valid.shape, dtype=np.float32)

        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            src_y0 = max(0, -dy)
            src_y1 = rgb.shape[0] - max(0, dy)
            src_x0 = max(0, -dx)
            src_x1 = rgb.shape[1] - max(0, dx)
            dst_y0 = max(0, dy)
            dst_y1 = rgb.shape[0] - max(0, -dy)
            dst_x0 = max(0, dx)
            dst_x1 = rgb.shape[1] - max(0, -dx)

            m = valid[src_y0:src_y1, src_x0:src_x1]
            sum_rgb[dst_y0:dst_y1, dst_x0:dst_x1] += np.where(m[:, :, None], rgb[src_y0:src_y1, src_x0:src_x1], 0.0)
            cnt[dst_y0:dst_y1, dst_x0:dst_x1] += m.astype(np.float32)

        fill = (~valid) & (cnt > 0)
        if not fill.any():
            break
        rgb[fill] = sum_rgb[fill] / cnt[fill, None]
        valid = valid | fill

    out[:, :, :3] = np.clip(rgb, 0, 255).astype(np.uint8)
    return out


def remove_white_bg(
    img: Image.Image,
    preserve_glow: bool = False,
    clear_holes_fn=None,
) -> Image.Image:
    rgb_img = img.convert("RGB")
    arr = np.array(rgb_img, dtype=np.float32)
    h, w, _ = arr.shape

    max_ch = arr.max(axis=2)
    min_ch = arr.min(axis=2)
    sat = max_ch - min_ch
    dist_white = np.sqrt(np.sum((255.0 - arr) ** 2, axis=2))

    # 1. Border-seeded exterior pure-white background BFS (strict for outline-free Pixar 3D renders)
    border_seed = np.zeros((h, w), dtype=bool)
    border_seed[0, :] = True
    border_seed[-1, :] = True
    border_seed[:, 0] = True
    border_seed[:, -1] = True

    pure_bg_cand = (min_ch >= 246.0) & (sat <= 9.0)
    bg_mask = _bfs_from_mask(border_seed, pure_bg_cand)

    # Clear known enclosed white background holes before soft glow un-matting
    if clear_holes_fn is not None:
        hole_mask = clear_holes_fn(arr, bg_mask)
        if hole_mask is not None and hole_mask.any():
            bg_mask = bg_mask | hole_mask

    alpha = np.where(bg_mask, 0.0, 255.0).astype(np.float32)
    out_rgb = arr.copy()

    if preserve_glow:
        # 2. Conservative secondary flood-fill for soft optical glows & coffee steam touching bg_mask.
        #    Strict thresholds protect Pixar 3D cream clouds, white beards, highlights & ivory robes.
        bg_dilated = np.array(
            Image.fromarray((bg_mask.astype(np.uint8) * 255)).filter(ImageFilter.MaxFilter(5))
        ) > 127
        glow_allowed = bg_mask | (
            ((min_ch >= 216.0) & (max_ch >= 242.0))
            | ((min_ch >= 224.0) & (sat <= 28.0))
        )
        glow_zone = _bfs_from_mask(bg_dilated, glow_allowed) & (~bg_mask)

        # Optical white-to-alpha un-matting
        white_delta = 255.0 - min_ch
        glow_a = np.clip((white_delta - 6.0) / 72.0, 0.0, 1.0)
        sat_boost = np.clip((sat - 10.0) / 70.0, 0.0, 1.0) * 0.35
        glow_a = np.clip(glow_a + sat_boost * glow_a, 0.0, 1.0)

        safe_a = np.maximum(glow_a, 0.14)[:, :, None]
        unmatted = np.clip((arr - 255.0 * (1.0 - glow_a[:, :, None])) / safe_a, 0.0, 255.0)

        alpha = np.where(glow_zone, glow_a * 255.0, alpha)
        out_rgb = np.where(glow_zone[:, :, None], unmatted, out_rgb)
    else:
        # Crisp 3-ring anti-aliased edge cleanup & white decontamination for structural objects
        bg_u8 = (bg_mask.astype(np.uint8) * 255)
        dil1 = np.array(Image.fromarray(bg_u8).filter(ImageFilter.MaxFilter(3))) > 127
        dil2 = np.array(Image.fromarray(bg_u8).filter(ImageFilter.MaxFilter(5))) > 127
        dil3 = np.array(Image.fromarray(bg_u8).filter(ImageFilter.MaxFilter(7))) > 127
        ring1 = dil1 & (~bg_mask)
        ring2 = dil2 & (~dil1) & (~bg_mask)
        ring3 = dil3 & (~dil2) & (~bg_mask)

        r1_soft = ring1 & (dist_white < 145.0) & (min_ch > 150.0) & (sat < 45.0)
        a1 = np.clip((dist_white - 16.0) / 86.0, 0.0, 1.0) * 255.0
        alpha = np.where(r1_soft, np.minimum(alpha, a1), alpha)

        r2_soft = ring2 & (min_ch > 205.0) & (sat < 32.0)
        a2 = np.clip((dist_white - 14.0) / 68.0, 0.0, 1.0) * 255.0
        alpha = np.where(r2_soft, np.minimum(alpha, a2), alpha)

        r3_soft = ring3 & (min_ch > 228.0) & (sat < 22.0)
        a3 = np.clip((dist_white - 12.0) / 52.0, 0.0, 1.0) * 255.0
        alpha = np.where(r3_soft, np.minimum(alpha, a3), alpha)

        semi = (alpha > 1.0) & (alpha < 252.0)
        safe_a = np.maximum(alpha / 255.0, 0.12)[:, :, None]
        decontam = np.clip((arr - 255.0 * (1.0 - alpha[:, :, None] / 255.0)) / safe_a, 0.0, 255.0)
        out_rgb = np.where(semi[:, :, None], decontam, out_rgb)

    alpha_img = Image.fromarray(np.clip(alpha, 0, 255).astype(np.uint8), mode="L")
    alpha_blur = np.array(alpha_img.filter(ImageFilter.GaussianBlur(radius=0.45)))
    alpha_final = np.minimum(np.array(alpha_img), alpha_blur)
    alpha_final[bg_mask] = 0

    if not preserve_glow:
        # Final 2px outer-contour defringe pass: taper bright low-sat halo pixels & decontaminate RGB
        solid = (alpha_final > 24).astype(np.uint8) * 255
        eroded = np.array(Image.fromarray(solid).filter(ImageFilter.MinFilter(5))) > 127
        outer_border = (alpha_final > 12) & (~eroded)
        defringe = outer_border & (min_ch > 158.0) & (sat < 44.0)
        if defringe.any():
            taper = np.clip((dist_white - 26.0) / 92.0, 0.0, 1.0)
            new_a = (alpha_final.astype(np.float32) / 255.0) * taper
            safe_na = np.maximum(new_a, 0.14)[:, :, None]
            clean_rgb = np.clip((out_rgb - 255.0 * (1.0 - new_a[:, :, None])) / safe_na, 0.0, 255.0)
            alpha_final = np.where(defringe, np.clip(new_a * 255.0, 0, 255).astype(np.uint8), alpha_final)
            out_rgb = np.where(defringe[:, :, None], clean_rgb, out_rgb)

    rgba = np.dstack([np.clip(out_rgb, 0, 255).astype(np.uint8), alpha_final])
    if not preserve_glow:
        rgba = bleed_alpha_rgb(rgba, iterations=5)
    return Image.fromarray(rgba, mode="RGBA")


def trim_alpha(img: Image.Image, thresh: int = 12):
    arr = np.array(img)
    mask = arr[:, :, 3] > thresh
    ys, xs = np.where(mask)
    if len(ys) == 0:
        return img, (0, 0, img.width, img.height)
    x0, y0, x1, y1 = int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1
    return img.crop((x0, y0, x1, y1)), (x0, y0, x1, y1)


def fit_on_canvas(img: Image.Image, canvas_w: int, canvas_h: int, max_w_ratio=0.90, max_h_ratio=0.90, bottom_pad_ratio=0.04) -> Image.Image:
    trimmed, _ = trim_alpha(img, thresh=14)
    cw, ch = trimmed.size
    scale = min((canvas_w * max_w_ratio) / max(cw, 1), (canvas_h * max_h_ratio) / max(ch, 1))
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    resized = trimmed.resize((nw, nh), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (canvas_w, canvas_h), (0, 0, 0, 0))
    px = (canvas_w - nw) // 2
    if bottom_pad_ratio is None:
        py = (canvas_h - nh) // 2
    else:
        py = canvas_h - int(round(canvas_h * bottom_pad_ratio)) - nh
        if py < int(canvas_h * 0.03):
            py = (canvas_h - nh) // 2
    canvas.paste(resized, (px, py), resized)
    return canvas


def clear_zone_pure_white(arr: np.ndarray, bg_mask: np.ndarray, zones, min_area=30, max_area=60000, min_ch_thresh=240.0, sat_thresh=16.0):
    h, w, _ = arr.shape
    min_ch = arr.min(axis=2)
    sat = arr.max(axis=2) - min_ch
    cand = (min_ch >= min_ch_thresh) & (sat <= sat_thresh) & (~bg_mask)
    zone_mask = np.zeros((h, w), dtype=bool)
    for (x0f, y0f, x1f, y1f) in zones:
        zone_mask[int(h * y0f):int(h * y1f), int(w * x0f):int(w * x1f)] = True
    out = np.zeros((h, w), dtype=bool)
    for count, _, ys, xs in _connected_components(cand & zone_mask):
        if min_area <= count <= max_area:
            out[ys, xs] = True
    return out


def clear_censer_holes(arr, bg_mask):
    # Clear pure-white enclosed loops inside left & right coiled dragon-ear handles (never touching center ash!)
    return clear_zone_pure_white(
        arr, bg_mask,
        zones=[(0.06, 0.30, 0.25, 0.54), (0.75, 0.30, 0.94, 0.54)],
        min_area=40, max_area=60000, min_ch_thresh=240.0, sat_thresh=14.0
    )


def clear_shrine_frame_holes(arr, bg_mask):
    # 1. Clear enclosed pure-white/soft-white triangles inside hanging lantern V-cords & tassels
    holes = clear_zone_pure_white(
        arr, bg_mask,
        zones=[(0.05, 0.27, 0.20, 0.54), (0.80, 0.27, 0.95, 0.54)],
        min_area=4, max_area=30000, min_ch_thresh=210.0, sat_thresh=28.0
    )
    # 2. Clear tiny enclosed white gaps between dragon horns/whiskers/claws & pillars
    dragon_holes = clear_zone_pure_white(
        arr, bg_mask,
        zones=[(0.14, 0.40, 0.34, 0.72), (0.66, 0.40, 0.86, 0.72)],
        min_area=4, max_area=12000, min_ch_thresh=225.0, sat_thresh=22.0
    )
    holes = holes | dragon_holes
    # 3. Clear the bright white arch stripe directly under the brass apron AND all neutral-gray floor shadows
    #    (walnut legs & brass apron are highly saturated warm tones: sat >= 45)
    h, w, _ = arr.shape
    min_ch = arr.min(axis=2)
    sat = arr.max(axis=2) - min_ch
    floor_zone = np.zeros((h, w), dtype=bool)
    floor_zone[int(h * 0.82):h, :] = True
    floor_cand = floor_zone & (min_ch >= 115.0) & (sat <= 30.0) & (~bg_mask)
    for count, _, ys, xs in _connected_components(floor_cand):
        if count >= 6:
            holes[ys, xs] = True
    # Soft outer floor contact shadow gradient
    outer_floor = np.zeros((h, w), dtype=bool)
    outer_floor[int(h * 0.85):h, :] = True
    outer_cand = outer_floor & (min_ch >= 145.0) & (sat <= 26.0) & (~bg_mask)
    holes = holes | outer_cand
    # 4. Targeted cleanup of the two warm-gray studio contact wedges tucked directly under rear wooden feet
    rear_wedges = clear_zone_pure_white(
        arr, bg_mask,
        zones=[(0.18, 0.87, 0.28, 0.96), (0.72, 0.87, 0.82, 0.96)],
        min_area=4, max_area=8000, min_ch_thresh=115.0, sat_thresh=46.0
    )
    holes = holes | rear_wedges
    return holes


def clear_caishen_holes(arr, bg_mask):
    # Clear the 2 square coin holes on left & right floating coins
    return clear_zone_pure_white(
        arr, bg_mask,
        zones=[(0.18, 0.36, 0.28, 0.46), (0.72, 0.36, 0.82, 0.46)],
        min_area=80, max_area=12000, min_ch_thresh=244.0, sat_thresh=12.0
    )


def clear_jackma_holes(arr, bg_mask):
    # Clear enclosed white background gap beneath floating parcel box (glowing golden orbit un-mats softly)
    return clear_zone_pure_white(
        arr, bg_mask,
        zones=[(0.62, 0.46, 0.84, 0.58)],
        min_area=60, max_area=35000, min_ch_thresh=244.0, sat_thresh=12.0
    )


def clear_claude_holes(arr, bg_mask):
    # Coffee cup handle loop (right side) + very subtle inner pure-white halo speckles near top
    return clear_zone_pure_white(
        arr, bg_mask,
        zones=[
            (0.80, 0.39, 0.88, 0.46),  # coffee cup handle loop
        ],
        min_area=60, max_area=12000, min_ch_thresh=244.0, sat_thresh=12.0
    )


def clear_gpt_holes(arr, bg_mask):
    # Emerald knot inner loops (top, UL, UR), jade ribbon loops (LL, LR), and gap below speech bubble
    # Ivory robe interior (x=0.38..0.62, y>=0.48) is strictly untouched!
    return clear_zone_pure_white(
        arr, bg_mask,
        zones=[
            (0.45, 0.08, 0.55, 0.16),  # top knot loop
            (0.32, 0.16, 0.41, 0.26),  # upper-left knot loop
            (0.59, 0.16, 0.68, 0.26),  # upper-right knot loop
            (0.30, 0.40, 0.39, 0.50),  # lower-left ribbon loop
            (0.61, 0.40, 0.69, 0.50),  # lower-right ribbon loop
            (0.64, 0.46, 0.78, 0.58),  # gap beneath jade speech bubble
        ],
        min_area=60, max_area=30000, min_ch_thresh=240.0, sat_thresh=16.0
    )


def clear_mazu_holes(arr, bg_mask):
    # Phoenix crown / lantern cord / tassel enclosed gaps (left/right edges)
    return clear_zone_pure_white(
        arr, bg_mask,
        zones=[
            (0.22, 0.20, 0.39, 0.40),
            (0.61, 0.20, 0.78, 0.40),
        ],
        min_area=60, max_area=18000, min_ch_thresh=244.0, sat_thresh=12.0
    )


def clear_liang_holes(arr, bg_mask):
    # Pure-white loops inside curling cyan water-swirl ribbons flanking the whale & tail
    # Center white dress shirt (x=0.42..0.58) and hair highlights (y<0.20) are strictly untouched!
    return clear_zone_pure_white(
        arr, bg_mask,
        zones=[
            (0.25, 0.45, 0.34, 0.56),  # left cyan swirl loop
            (0.66, 0.44, 0.75, 0.54),  # right cyan swirl loop
            (0.35, 0.56, 0.40, 0.63),  # small gap between left sleeve & torso
            (0.60, 0.56, 0.65, 0.63),  # small gap between right sleeve & torso
        ],
        min_area=60, max_area=20000, min_ch_thresh=244.0, sat_thresh=12.0
    )


def clear_bezos_holes(arr, bg_mask):
    # Tiny enclosed gaps between lower robe folds & cloud
    return clear_zone_pure_white(
        arr, bg_mask,
        zones=[(0.33, 0.56, 0.40, 0.65), (0.60, 0.56, 0.67, 0.65)],
        min_area=40, max_area=10000, min_ch_thresh=246.0, sat_thresh=10.0
    )


def process_deities():
    os.makedirs(DEITIES_OUT, exist_ok=True)
    hole_map = {
        "caishen": clear_caishen_holes,
        "jackma": clear_jackma_holes,
        "claude": clear_claude_holes,
        "gpt": clear_gpt_holes,
        "mazu": clear_mazu_holes,
        "liangwenfeng": clear_liang_holes,
        "bezos": clear_bezos_holes,
    }
    for did in DEITY_IDS:
        raw_path = find_raw_file(did)
        img = Image.open(raw_path)
        clean = remove_white_bg(img, preserve_glow=True, clear_holes_fn=hole_map.get(did))
        out = fit_on_canvas(clean, 1024, 1024, max_w_ratio=0.97, max_h_ratio=0.97, bottom_pad_ratio=0.015)
        out_path = os.path.join(DEITIES_OUT, f"{did}.png")
        out.save(out_path, "PNG")
        arr = np.array(out)
        corners = [int(arr[0, 0, 3]), int(arr[0, -1, 3]), int(arr[-1, 0, 3]), int(arr[-1, -1, 3])]
        print(f"[deity] {did}: {out.size} cornersAlpha={corners}")


def process_backdrop():
    raw = Image.open(find_raw_file("backdrop"))
    clean = remove_white_bg(raw, preserve_glow=False)
    out = fit_on_canvas(clean, 1536, 1536, max_w_ratio=0.95, max_h_ratio=0.95, bottom_pad_ratio=None)
    out.save(os.path.join(SCENE_OUT, "backdrop.png"), "PNG")
    print(f"[scene] backdrop.png: {out.size}")


def process_shrine_frame():
    raw = Image.open(find_raw_file("shrine_frame"))
    clean = remove_white_bg(raw, preserve_glow=False, clear_holes_fn=clear_shrine_frame_holes)
    trimmed, (x0, y0, x1, y1) = trim_alpha(clean, thresh=14)
    tw, th = trimmed.size

    target_h = 1680
    target_w = int(round(tw * (target_h / th)))
    out = trimmed.resize((target_w, target_h), Image.Resampling.LANCZOS)
    out.save(os.path.join(SCENE_OUT, "shrine_frame.png"), "PNG")

    def norm_x(rx):
        return round((rx - x0) / tw, 4)

    def norm_y(ry):
        return round((ry - y0) / th, 4)

    # Measured exact pixel landmarks on assets/raw_pixar/shrine_frame.jpeg (1728x2304):
    # - Plaque crimson interior: x=608..1128, y=796..926
    # - Alcove opening between coiled dragon pillars: x=502..1226, y=994..1652
    # - Glossy walnut altar tabletop: back=1652, front=1770
    layout = {
        "frameWidth": target_w,
        "frameHeight": target_h,
        "aspectRatio": round(target_w / target_h, 4),
        "alcove": {
            "left": norm_x(502),
            "right": norm_x(1226),
            "top": norm_y(994),
            "bottom": norm_y(1652),
            "width": round((1226 - 502) / tw, 4),
            "height": round((1652 - 994) / th, 4),
        },
        "plaque": {
            "left": norm_x(608),
            "top": norm_y(796),
            "width": round((1128 - 608) / tw, 4),
            "height": round((926 - 796) / th, 4),
        },
        "tabletopBackY": norm_y(1652),
        "tabletopFrontY": norm_y(1770),
        "tabletopCenterY": norm_y(1711),
    }
    print(f"[scene] shrine_frame.png: {out.size} raw_bbox=({x0},{y0})-({x1},{y1}) ar={layout['aspectRatio']}")
    return layout


def _build_door_back(wood_sample_rgb: np.ndarray, out_w: int, out_h: int, is_left: bool) -> Image.Image:
    """
    Synthesize a realistic Pixar-grained dark crimson-walnut palace door interior back
    using real red wood grain sampled from shrine_doors.jpeg (no mirrored lion knocker!).
    """
    sh, sw, _ = wood_sample_rgb.shape
    # Tile/resize wood sample and color-match to shrine_frame's warm cinnabar-chestnut lacquer (#7f2f24-#994a29)
    tile = Image.fromarray(wood_sample_rgb, mode="RGB").resize((out_w, out_h), Image.Resampling.BICUBIC)
    arr = np.array(tile, dtype=np.float32) * np.array([0.92, 0.80, 0.72], dtype=np.float32)

    # Gentle warm interior gradient (slightly warmer toward the sanctuary opening side)
    yy = np.linspace(0.0, 1.0, out_h)[:, None]
    xx = np.linspace(0.0, 1.0, out_w)[None, :]
    glow_x = xx if is_left else (1.0 - xx)
    shade = 0.86 + 0.16 * (1.0 - yy * 0.45) + 0.12 * glow_x
    arr = np.clip(arr * shade[:, :, None], 0, 255).astype(np.uint8)
    back = Image.fromarray(arr, mode="RGB").convert("RGBA")
    d = ImageDraw.Draw(back)

    # Outer molded cinnabar-chestnut door stile bevel
    d.rectangle((0, 0, out_w - 1, out_h - 1), outline=(76, 26, 16, 255), width=8)
    d.rectangle((12, 12, out_w - 13, out_h - 13), outline=(148, 66, 38, 235), width=2)

    # Recessed upper & lower wood panels with rich 3D beveled shadow + warm golden-ochre catchlight lip
    mx = int(out_w * 0.11)
    u_top, u_bot = int(out_h * 0.065), int(out_h * 0.482)
    l_top, l_bot = int(out_h * 0.580), int(out_h * 0.922)
    inner_edge_is_left = not is_left
    for (py0, py1) in ((u_top, u_bot), (l_top, l_bot)):
        overlay = Image.new("RGBA", (out_w, out_h), (0, 0, 0, 0))
        od = ImageDraw.Draw(overlay)
        od.rectangle((mx, py0, out_w - mx, py1), fill=(48, 14, 9, 52), outline=(62, 20, 12, 235), width=6)
        # Soft cast shadow along top & inner/left recessed edges
        od.rectangle((mx + 3, py0 + 3, out_w - mx - 3, py0 + 13), fill=(36, 10, 7, 130))
        if inner_edge_is_left:
            od.rectangle((mx + 3, py0 + 3, mx + 13, py1 - 3), fill=(36, 10, 7, 110))
        else:
            od.rectangle((out_w - mx - 13, py0 + 3, out_w - mx - 3, py1 - 3), fill=(36, 10, 7, 110))
        # Warm golden-ochre catchlight along bottom inner panel lip
        od.rectangle((mx + 4, py1 - 6, out_w - mx - 4, py1 - 3), fill=(204, 144, 74, 155))
        od.rectangle((mx + 10, py0 + 10, out_w - mx - 10, py1 - 10), outline=(176, 124, 62, 125), width=2)
        back = Image.alpha_composite(back, overlay)

    d = ImageDraw.Draw(back)
    # Thicker horizontal solid wood cross-battens in warm cinnabar lacquer
    for cy_f, half_f in ((0.530, 0.028), (0.955, 0.024)):
        by0 = int(out_h * (cy_f - half_f))
        by1 = int(out_h * (cy_f + half_f))
        if cy_f > 0.9:
            by0 = int(out_h * 0.930)
            by1 = out_h - 6
        else:
            sh_ov = Image.new("RGBA", (out_w, out_h), (0, 0, 0, 0))
            ImageDraw.Draw(sh_ov).rectangle((10, by1, out_w - 10, by1 + 10), fill=(32, 10, 6, 95))
            back = Image.alpha_composite(back, sh_ov)
            d = ImageDraw.Draw(back)
        d.rectangle((10, by0, out_w - 10, by1), fill=(114, 44, 24, 255))
        d.line((10, by0, out_w - 10, by0), fill=(166, 78, 42, 225), width=3)
        d.line((10, by1, out_w - 10, by1), fill=(54, 18, 10, 235), width=4)

    # Middle center cross-rail antique-gold thin accent
    ry = int(out_h * 0.532)
    d.line((mx, ry, out_w - mx, ry), fill=(154, 112, 52, 110), width=2)

    # Antique-bronze hinge straps on the inner hinge edge (door-back is rotated 180deg around Y,
    # so the physical hinge touching the pillar sits at the opposite image edge!)
    for hy_f in (0.16, 0.53, 0.84):
        hy = int(out_h * hy_f)
        strap_w = int(out_w * 0.16)
        strap_h = max(16, int(out_h * 0.024))
        sx0 = (out_w - 4 - strap_w) if is_left else 4
        sx1 = (out_w - 4) if is_left else (4 + strap_w)
        d.rounded_rectangle((sx0, hy - strap_h // 2, sx1, hy + strap_h // 2), radius=4, fill=(104, 78, 38, 255), outline=(52, 34, 14, 255), width=2)
        # Tiny brass rivet dots
        for rf in (0.28, 0.72):
            rx = int(sx0 + (sx1 - sx0) * rf)
            d.ellipse((rx - 3, hy - 3, rx + 3, hy + 3), fill=(186, 148, 76, 255))

    return back


def process_shrine_doors(alcove_info: dict, frame_w: int, frame_h: int):
    """
    Trim assets/raw_pixar/shrine_doors.jpeg strictly to the frameless crimson door pair,
    split cleanly down the dark center seam (x=1023), splice symmetrical lattice bands
    with recessed perimeter bevel shading, AND synthesize matching dark rosewood interior
    back leaves (no mirrored lion knocker!).
    """
    sd = Image.open(find_raw_file("shrine_doors")).convert("RGBA")
    arr = np.array(sd)

    # Exact outer door leaf bounds (no outer wood jamb on Pixar doors!)
    # Left leaf: x=361..1022 (w=661)
    # Right leaf: x=1024..1685 (w=661)
    left_raw = arr[:, 361:1022]
    right_raw = arr[:, 1024:1685]

    # Sample clean vertical red wood grain strip from lower door panel (between stud rows)
    wood_sample = left_raw[1535:1615, 110:560, :3].copy()

    alcove_px_w = alcove_info["width"] * frame_w
    alcove_px_h = alcove_info["height"] * frame_h
    target_leaf_ratio = (alcove_px_w / 2.0) / alcove_px_h  # ~0.550

    # Symmetrical horizontal band splice keeping all 4 lattice corners, floral medallion,
    # intact bottom brass lattice rail, lion-head knocker + ring, 1 row of 4 studs & corner brackets:
    # - Band 1 (y=203..612): Top wood rail + upper half of floral medallion (409px)
    # - Band 2 (y=990..1124): Matching lower half of floral medallion + intact bottom brass rail (134px)
    # - Band 3 (y=1124..1430): Complete brass lion-head knocker, hanging ring & pull bar (306px)
    # - Band 4 (y=1430..1555): 1 crisp row of 4 round brass studs (125px)
    # - Band 5 (y=1705..1880): Bottom wood panel + carved brass corner cloud brackets (175px)
    # Total = 1149px for width 661px -> ratio 0.575 (matches ~0.550 cleanly!)
    bands = [
        (203, 612),
        (990, 1124),
        (1124, 1430),
        (1430, 1555),
        (1705, 1880),
    ]

    out_w = 560
    out_h = int(round(out_w / target_leaf_ratio))

    def splice_leaf(leaf_arr: np.ndarray, is_left: bool) -> Image.Image:
        pieces = [leaf_arr[y0:y1].astype(np.float32) for (y0, y1) in bands]
        # Feather-match luminance across the lattice splice seam (Band 0 bottom vs Band 1 top)
        # so the crimson outer wood stile has zero visible horizontal tonal step!
        outer_cols = slice(6, 54) if is_left else slice(-54, -6)
        b0_edge = pieces[0][-10:, outer_cols, :3].mean(axis=(0, 1))
        b1_edge = pieces[1][:10, outer_cols, :3].mean(axis=(0, 1))
        gain = np.clip(b0_edge / np.maximum(b1_edge, 1.0), 0.78, 1.32)
        h1 = pieces[1].shape[0]
        # Smoothly apply gain across Band 1 and feather down to 1.0 over the top 90px of Band 2
        pieces[1][:, :, :3] = np.clip(pieces[1][:, :, :3] * gain[None, None, :], 0, 255)
        ramp = np.linspace(1.0, 0.0, min(90, pieces[2].shape[0]))[:, None, None]
        b2_gain = 1.0 + (gain[None, None, :] - 1.0) * ramp
        pieces[2][:len(ramp), :, :3] = np.clip(pieces[2][:len(ramp), :, :3] * b2_gain, 0, 255)
        stacked = np.concatenate(pieces, axis=0).astype(np.uint8)
        out_img = Image.fromarray(stacked, mode="RGBA").resize((out_w, out_h), Image.Resampling.LANCZOS)

        # Recessed perimeter bevel shading so closed doors look physically seated in the jamb
        shade_arr = np.zeros((out_h, out_w, 4), dtype=np.float32)
        yy = np.arange(out_h, dtype=np.float32)[:, None]
        xx = np.arange(out_w, dtype=np.float32)[None, :]
        top_sh = np.clip((14.0 - yy) / 14.0, 0.0, 1.0) * 125.0
        bot_sh = np.clip((yy - (out_h - 14.0)) / 14.0, 0.0, 1.0) * 115.0
        outer_x = xx if is_left else (out_w - 1.0 - xx)
        inner_x = (out_w - 1.0 - xx) if is_left else xx
        out_sh = np.clip((12.0 - outer_x) / 12.0, 0.0, 1.0) * 105.0
        seam_sh = np.clip((7.0 - inner_x) / 7.0, 0.0, 1.0) * 160.0
        alpha_sh = np.maximum(np.maximum(top_sh, bot_sh), np.maximum(out_sh, seam_sh))
        shade_arr[:, :, 0] = 28.0
        shade_arr[:, :, 1] = 8.0
        shade_arr[:, :, 2] = 5.0
        shade_arr[:, :, 3] = np.clip(alpha_sh, 0, 200)
        out_img = Image.alpha_composite(out_img, Image.fromarray(shade_arr.astype(np.uint8), mode="RGBA"))

        draw = ImageDraw.Draw(out_img)
        draw.rectangle((0, 0, out_w - 1, out_h - 1), outline=(52, 14, 9, 255), width=2)
        return out_img

    left_img = splice_leaf(left_raw, is_left=True)
    right_img = splice_leaf(right_raw, is_left=False)
    left_img.save(os.path.join(SCENE_OUT, "shrine_door_left.png"), "PNG")
    right_img.save(os.path.join(SCENE_OUT, "shrine_door_right.png"), "PNG")

    back_left = _build_door_back(wood_sample, out_w, out_h, is_left=True)
    back_right = _build_door_back(wood_sample, out_w, out_h, is_left=False)
    back_left.save(os.path.join(SCENE_OUT, "shrine_door_back_left.png"), "PNG")
    back_right.save(os.path.join(SCENE_OUT, "shrine_door_back_right.png"), "PNG")
    print(f"[scene] shrine_door front/back L+R: {left_img.size} target_leaf_ratio={target_leaf_ratio:.4f}")


def process_censer():
    """
    Remove white background + enclosed coiled dragon-ear handle loops, trim tightly,
    and split cleanly along the curved golden front inner rim lip directly beneath
    the granular gray ash mound into censer_back.png and censer_front.png.
    """
    raw = Image.open(find_raw_file("censer"))
    clean = remove_white_bg(raw, preserve_glow=False, clear_holes_fn=clear_censer_holes)
    trimmed, (x0, y0, x1, y1) = trim_alpha(clean, thresh=14)
    tw, th = trimmed.size
    rgb = np.array(trimmed)[:, :, :3]

    # Fit symmetric quadratic curve y = a*(x - cx)^2 + c right beneath the pale-gray ash mound
    cx_mid = tw / 2.0
    sample_xs, sample_ys = [], []
    for rx in range(int(tw * 0.28), int(tw * 0.72), 16):
        col = rgb[int(th * 0.04):int(th * 0.22), rx]
        sat = col.max(axis=1) - col.min(axis=1)
        ash = np.where((col.min(axis=1) > 150) & (sat < 38))[0]
        if len(ash) >= 4:
            yb = int(th * 0.04) + int(ash.max())
            sample_xs.append(rx)
            sample_ys.append(yb)

    dx = np.array(sample_xs, dtype=np.float64) - cx_mid
    ys_fit = np.array(sample_ys, dtype=np.float64)
    med = np.median(ys_fit)
    keep = np.abs(ys_fit - med) < 28
    dx, ys_fit = dx[keep], ys_fit[keep]
    A = np.vstack([dx ** 2, np.ones_like(dx)]).T
    a_coef, c_coef = np.linalg.lstsq(A, ys_fit, rcond=None)[0]
    print(f"[censer] Lip fit: a={a_coef:.6f}, c={c_coef:.2f}, points={len(dx)}")

    target_w = 1200
    scale = target_w / tw
    target_h = int(round(th * scale))
    resized = trimmed.resize((target_w, target_h), Image.Resampling.LANCZOS)
    r_arr = np.array(resized)

    xs_r = np.arange(target_w, dtype=np.float64)
    y_curve_r = (a_coef / scale) * ((xs_r - target_w / 2.0) ** 2) + (c_coef * scale)

    yy = np.arange(target_h, dtype=np.float64)[:, None]
    # Keep coiled dragon-ear handles 100% intact in the front layer
    mouth_mask = (xs_r[None, :] >= target_w * 0.24) & (xs_r[None, :] <= target_w * 0.76)
    is_back = mouth_mask & (yy <= (y_curve_r[None, :] + 3.0))
    is_front = (~mouth_mask) | (yy >= (y_curve_r[None, :] + 0.5))

    back_arr = r_arr.copy()
    back_arr[~is_back, 3] = 0
    front_arr = r_arr.copy()
    front_arr[~is_front, 3] = 0

    Image.fromarray(back_arr, mode="RGBA").save(os.path.join(SCENE_OUT, "censer_back.png"), "PNG")
    Image.fromarray(front_arr, mode="RGBA").save(os.path.join(SCENE_OUT, "censer_front.png"), "PNG")

    # Ash insertion center Y right in the middle of the granular gray ash mound
    ash_center_y = round(((c_coef - 62.0) * scale) / target_h, 4)
    lip_center_y = round((c_coef * scale) / target_h, 4)
    print(f"[scene] censer_back/front.png: {target_w}x{target_h}, ashCenterY={ash_center_y}, lipCenterY={lip_center_y}")
    return {
        "width": target_w,
        "height": target_h,
        "aspectRatio": round(target_w / target_h, 4),
        "ashCenterX": 0.5,
        "ashCenterY": ash_center_y,
        "lipCenterY": lip_center_y,
    }


def process_incense_pack():
    raw = Image.open(find_raw_file("incense_pack"))
    clean = remove_white_bg(raw, preserve_glow=False)
    trimmed, _ = trim_alpha(clean, thresh=14)
    tw, th = trimmed.size
    target_h = 720
    target_w = int(round(tw * (target_h / th)))
    out = trimmed.resize((target_w, target_h), Image.Resampling.LANCZOS)
    out.save(os.path.join(SCENE_OUT, "incense_pack.png"), "PNG")
    print(f"[scene] incense_pack.png: {out.size}")
    return {"width": target_w, "height": target_h, "aspectRatio": round(target_w / target_h, 4)}


def create_tray_icon():
    size = 256
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.ellipse((14, 14, size - 14, size - 14), fill=(110, 22, 20, 245), outline=(245, 200, 92, 255), width=10)
    d.ellipse((28, 28, size - 28, size - 28), outline=(215, 160, 58, 180), width=3)
    roof = [
        (38, 106), (68, 92), (96, 62), (128, 52), (160, 62), (188, 92), (218, 106),
        (206, 122), (182, 118), (74, 118), (50, 122)
    ]
    d.polygon(roof, fill=(212, 48, 38, 255), outline=(246, 203, 96, 255))
    d.line(roof + [roof[0]], fill=(246, 203, 96, 255), width=5)
    d.ellipse((116, 38, 140, 62), fill=(255, 219, 108, 255), outline=(140, 72, 20, 255), width=3)
    d.rounded_rectangle((68, 116, 188, 198), radius=10, fill=(142, 26, 22, 255), outline=(246, 203, 96, 255), width=6)
    d.rounded_rectangle((90, 130, 166, 190), radius=6, fill=(255, 204, 88, 255), outline=(196, 126, 34, 255), width=3)
    d.ellipse((112, 142, 144, 174), fill=(255, 245, 204, 255))
    d.pieslice((98, 166, 158, 210), start=180, end=360, fill=(208, 44, 34, 255))
    d.rounded_rectangle((52, 194, 204, 216), radius=8, fill=(92, 44, 24, 255), outline=(246, 203, 96, 255), width=5)
    icon_64 = img.resize((64, 64), Image.Resampling.LANCZOS)
    icon_64.save(TRAY_ICON_PATH, "PNG")
    img.save(TRAY_ICO_PATH, format="ICO", sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])
    print(f"[tray] Created tray icons: {TRAY_ICON_PATH}, {TRAY_ICO_PATH}")


def build_qa_sheet():
    out_path = os.path.join(os.environ.get("TEMP", ROOT), "assets_qa_sheet.png")
    sheet = Image.new("RGBA", (1520, 920), (22, 16, 30, 255))
    d = ImageDraw.Draw(sheet)

    def paste_fit(img_path, x, y, box_w, box_h, label):
        d.rectangle((x, y, x + box_w, y + box_h), fill=(40, 20, 26, 255), outline=(168, 124, 62, 190), width=2)
        im = Image.open(img_path).convert("RGBA")
        scale = min((box_w - 16) / im.width, (box_h - 32) / im.height)
        nw, nh = max(1, int(im.width * scale)), max(1, int(im.height * scale))
        rz = im.resize((nw, nh), Image.Resampling.LANCZOS)
        sheet.paste(rz, (x + (box_w - nw) // 2, y + 8 + (box_h - 28 - nh) // 2), rz)
        d.text((x + 8, y + box_h - 20), label, fill=(255, 232, 178, 255))

    for i, did in enumerate(DEITY_IDS):
        paste_fit(os.path.join(DEITIES_OUT, f"{did}.png"), 20 + i * 212, 20, 200, 260, did)

    paste_fit(os.path.join(SCENE_OUT, "backdrop.png"), 20, 305, 280, 290, "backdrop")
    paste_fit(os.path.join(SCENE_OUT, "shrine_frame.png"), 315, 305, 280, 290, "shrine_frame")

    d.rectangle((610, 305, 890, 595), fill=(40, 20, 26, 255), outline=(168, 124, 62, 190), width=2)
    dl = Image.open(os.path.join(SCENE_OUT, "shrine_door_left.png"))
    dr = Image.open(os.path.join(SCENE_OUT, "shrine_door_right.png"))
    combo = Image.new("RGBA", (dl.width + dr.width, dl.height), (0, 0, 0, 0))
    combo.paste(dl, (0, 0))
    combo.paste(dr, (dl.width, 0))
    sc = min(260 / combo.width, 250 / combo.height)
    combo_r = combo.resize((int(combo.width * sc), int(combo.height * sc)), Image.Resampling.LANCZOS)
    sheet.paste(combo_r, (610 + (280 - combo_r.width) // 2, 315 + (250 - combo_r.height) // 2), combo_r)
    d.text((618, 575), "doors L+R spliced", fill=(255, 232, 178, 255))

    paste_fit(os.path.join(SCENE_OUT, "censer_back.png"), 905, 305, 200, 290, "censer_back")
    paste_fit(os.path.join(SCENE_OUT, "censer_front.png"), 1120, 305, 200, 290, "censer_front")
    paste_fit(os.path.join(SCENE_OUT, "incense_pack.png"), 1335, 305, 165, 290, "incense_pack")

    # Sandwich occlusion test: back -> 3 dummy sticks -> front
    d.rectangle((20, 615, 500, 900), fill=(24, 34, 52, 255), outline=(168, 124, 62, 190), width=2)
    cb = Image.open(os.path.join(SCENE_OUT, "censer_back.png"))
    cf = Image.open(os.path.join(SCENE_OUT, "censer_front.png"))
    mock = Image.new("RGBA", cb.size, (0, 0, 0, 0))
    mock.paste(cb, (0, 0), cb)
    md = ImageDraw.Draw(mock)
    for ox in (-52, 0, 52):
        md.rectangle((mock.width // 2 + ox - 7, 25, mock.width // 2 + ox + 7, 175), fill=(215, 154, 78, 255))
        md.rectangle((mock.width // 2 + ox - 5, 120, mock.width // 2 + ox + 5, 210), fill=(192, 42, 36, 255))
    mock.paste(cf, (0, 0), cf)
    msc = min(440 / mock.width, 250 / mock.height)
    mr = mock.resize((int(mock.width * msc), int(mock.height * msc)), Image.Resampling.LANCZOS)
    sheet.paste(mr, (20 + (480 - mr.width) // 2, 625 + (250 - mr.height) // 2), mr)
    d.text((28, 880), "censer sandwich occlusion test (back -> sticks -> front)", fill=(255, 232, 178, 255))

    # Door interior back leaves preview
    d.rectangle((520, 615, 890, 900), fill=(40, 20, 26, 255), outline=(168, 124, 62, 190), width=2)
    bl_p = os.path.join(SCENE_OUT, "shrine_door_back_left.png")
    br_p = os.path.join(SCENE_OUT, "shrine_door_back_right.png")
    if os.path.exists(bl_p) and os.path.exists(br_p):
        bl = Image.open(bl_p)
        br = Image.open(br_p)
        bcombo = Image.new("RGBA", (bl.width + br.width, bl.height), (0, 0, 0, 0))
        bcombo.paste(bl, (0, 0))
        bcombo.paste(br, (bl.width, 0))
        bsc = min(340 / bcombo.width, 250 / bcombo.height)
        bcr = bcombo.resize((int(bcombo.width * bsc), int(bcombo.height * bsc)), Image.Resampling.LANCZOS)
        sheet.paste(bcr, (520 + (370 - bcr.width) // 2, 625 + (250 - bcr.height) // 2), bcr)
    d.text((530, 880), "doors back L+R (wood interior)", fill=(255, 232, 178, 255))

    sheet.save(out_path, "PNG")
    print(f"[qa] Saved QA collage: {out_path}")


def main():
    print(f"[src] Processing raw assets from: {RAW_DIR}")
    os.makedirs(DEITIES_OUT, exist_ok=True)
    os.makedirs(SCENE_OUT, exist_ok=True)

    create_tray_icon()
    if "--tray-only" in sys.argv:
        return

    process_deities()
    process_backdrop()
    frame_layout = process_shrine_frame()
    process_shrine_doors(frame_layout["alcove"], frame_layout["frameWidth"], frame_layout["frameHeight"])
    censer_layout = process_censer()
    pack_layout = process_incense_pack()

    full_layout = {
        "source": os.path.basename(RAW_DIR),
        "frame": frame_layout,
        "censer": censer_layout,
        "incensePack": pack_layout,
    }
    with open(LAYOUT_PATH, "w", encoding="utf-8") as f:
        json.dump(full_layout, f, indent=2, ensure_ascii=False)
    print(f"[layout] Wrote {LAYOUT_PATH}")

    build_qa_sheet()


if __name__ == "__main__":
    main()
