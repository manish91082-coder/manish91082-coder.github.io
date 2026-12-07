import hashlib
import io
import json
import re
import time
import zipfile
from pathlib import Path

import requests
from PIL import Image, ImageDraw, ImageOps
from ddgs import DDGS

MANIFEST = Path("gramsetu/BATCH60-discovery-request.json")
OUT = Path("batch60-bulk-discovery")
WEBP_DIR = OUT / "webp"
SHEET_DIR = OUT / "contact-sheets"
WEBP_DIR.mkdir(parents=True, exist_ok=True)
SHEET_DIR.mkdir(parents=True, exist_ok=True)

Image.MAX_IMAGE_PIXELS = 80_000_000
session = requests.Session()
session.headers.update({
    "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36",
    "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
})

manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
items = manifest["items"]
max_per_sku = int(manifest.get("max_candidates_per_sku", 3))
max_search_results = max(5, max_per_sku + 2)
seen_urls = set()
seen_hashes = set()
rows = []
tiles = []

def safe_name(value):
    return re.sub(r"[^A-Za-z0-9_-]+", "_", value).strip("_")

def english_name(product_name):
    match = re.search(r"\(([^)]+)\)", product_name or "")
    return match.group(1).strip() if match else (product_name or "")

def make_query(item):
    name = english_name(item.get("product_name", ""))
    category = (item.get("category_group") or "").lower()
    if category in ("gomutra", "panchagavya"):
        prefix = "Panchagavya cow based"
    elif category == "gobar":
        prefix = "cow dung village made"
    elif category == "biogas":
        prefix = "organic manure bio-slurry agriculture"
    elif category in ("crafts", "textiles"):
        prefix = "Madhya Pradesh handmade artisan"
    elif category == "spices":
        prefix = "Indian spice"
    elif category in ("produce", "grains"):
        prefix = "Madhya Pradesh farm"
    else:
        prefix = "India village product"
    return f"{prefix} {name} actual product photo no logo"

def add_tile(path, sku, rank, title):
    im = Image.open(path).convert("RGB")
    im.thumbnail((300, 205), Image.Resampling.LANCZOS)
    tile = Image.new("RGB", (330, 270), "white")
    tile.paste(im, ((330 - im.width) // 2, 6))
    draw = ImageDraw.Draw(tile)
    draw.text((8, 218), f"{sku}  candidate {rank}", fill="black")
    draw.text((8, 238), (title or "")[:48], fill="black")
    tiles.append(tile)

with DDGS() as ddgs:
    for index, item in enumerate(items, start=1):
        sku = item["product_id"]
        query = item.get("search_query") or make_query(item)
        sku_row = {
            "product_id": sku,
            "product_name": item["product_name"],
            "category_group": item.get("category_group"),
            "priority": item.get("priority"),
            "search_query": query,
            "candidates": [],
        }
        try:
            results = list(ddgs.images(query, max_results=max_search_results))
        except Exception as exc:
            sku_row["search_error"] = f"{type(exc).__name__}: {exc}"
            rows.append(sku_row)
            time.sleep(1.0)
            continue

        selected = 0
        for result in results:
            if selected >= max_per_sku:
                break
            image_url = result.get("image") or result.get("thumbnail")
            source_url = result.get("url") or result.get("source")
            title = result.get("title") or ""
            if not image_url or image_url in seen_urls:
                continue
            seen_urls.add(image_url)
            try:
                response = session.get(
                    image_url,
                    headers={"Referer": source_url or ""},
                    timeout=(15, 45),
                )
                response.raise_for_status()
                raw = response.content
                if not raw or len(raw) > 15 * 1024 * 1024:
                    raise ValueError(f"Invalid image payload size: {len(raw)}")
                original_sha = hashlib.sha256(raw).hexdigest()
                if original_sha in seen_hashes:
                    continue
                im = Image.open(io.BytesIO(raw))
                im.load()
                if im.width < 220 or im.height < 220:
                    raise ValueError(f"Image too small: {im.size}")
                original_format = im.format or "unknown"
                im = ImageOps.exif_transpose(im).convert("RGB")
                width, height = im.size
                im.thumbnail((1800, 1800), Image.Resampling.LANCZOS)
                selected += 1
                safe = safe_name(sku)
                target = WEBP_DIR / f"{safe}__{selected}.webp"
                im.save(target, "WEBP", quality=88, method=6)
                webp = target.read_bytes()
                webp_sha = hashlib.sha256(webp).hexdigest()
                seen_hashes.add(original_sha)
                record = {
                    "candidate_rank": selected,
                    "image_url": image_url,
                    "source_page_url": source_url,
                    "source_title": title,
                    "source_sha256": original_sha,
                    "source_bytes": len(raw),
                    "source_format": original_format,
                    "width": width,
                    "height": height,
                    "webp_sha256": webp_sha,
                    "webp_bytes": len(webp),
                    "webp_path": str(target),
                    "download_status": "DOWNLOADED_UNREVIEWED",
                    "brand_status": "NOT_VISUALLY_REVIEWED",
                    "product_form_status": "NOT_VISUALLY_REVIEWED",
                }
                sku_row["candidates"].append(record)
                add_tile(target, sku, selected, title)
            except Exception as exc:
                sku_row["candidates"].append({
                    "candidate_rank": selected + 1,
                    "image_url": image_url,
                    "source_page_url": source_url,
                    "source_title": title,
                    "download_status": "FAILED",
                    "error": f"{type(exc).__name__}: {exc}",
                })
        sku_row["downloaded_candidates"] = sum(
            1 for c in sku_row["candidates"] if c["download_status"] == "DOWNLOADED_UNREVIEWED"
        )
        rows.append(sku_row)
        if index % 10 == 0:
            print(f"Processed {index}/{len(items)} SKUs; downloaded {sum(r.get('downloaded_candidates',0) for r in rows)} images")
        time.sleep(0.7)

# Contact sheets: 20 candidates per sheet, 4 columns x 5 rows.
for start in range(0, len(tiles), 20):
    group = tiles[start:start + 20]
    sheet = Image.new("RGB", (4 * 330, 5 * 270), (238, 242, 242))
    for i, tile in enumerate(group):
        sheet.paste(tile, ((i % 4) * 330, (i // 4) * 270))
    sheet.save(SHEET_DIR / f"contact-sheet-{start // 20 + 1:02d}.jpg", quality=90)

summary = {
    "batch": manifest.get("batch", "BATCH60"),
    "purpose": "Bulk discovery only. Every image is UNREVIEWED until full-resolution human pixel/brand and exact product-form QA.",
    "skus_requested": len(items),
    "candidate_images_downloaded": sum(r.get("downloaded_candidates", 0) for r in rows),
    "skus_with_candidates": sum(1 for r in rows if r.get("downloaded_candidates", 0) > 0),
    "skus_with_three_candidates": sum(1 for r in rows if r.get("downloaded_candidates", 0) >= 3),
    "skus_with_zero_candidates": sum(1 for r in rows if r.get("downloaded_candidates", 0) == 0),
    "rows": rows,
}
(OUT / "report.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
Path("gramsetu/BATCH60-discovery-results.json").write_text(
    json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8"
)

with zipfile.ZipFile("BATCH60-bulk-discovery.zip", "w", zipfile.ZIP_DEFLATED) as archive:
    for path in OUT.rglob("*"):
        if path.is_file():
            archive.write(path, path.relative_to(OUT))

print(json.dumps({k: summary[k] for k in (
    "skus_requested", "candidate_images_downloaded", "skus_with_candidates",
    "skus_with_three_candidates", "skus_with_zero_candidates"
)}, ensure_ascii=False))
if summary["candidate_images_downloaded"] == 0:
    raise SystemExit("No candidate images were downloaded")

# 2026-12-07: discovery output is committed by workflow with pull --rebase retry-safe synchronization.
