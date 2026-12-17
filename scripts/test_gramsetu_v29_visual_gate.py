#!/usr/bin/env python3
"""V2.9 fail-closed regression for visible-brand OCR and public gallery suppression."""
import ast
import json
import re
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageOps
import pytesseract

WORKER=Path("scripts/gramsetu_fast_image_wave_v7.py")
AGGREGATOR=Path("scripts/gramsetu_parallel_wave_aggregate_v7.py")
WORKFLOW=Path(".github/workflows/gramsetu-image-factory-v7.yml")

def load_ocr():
    tree=ast.parse(WORKER.read_text(encoding="utf-8"))
    wanted={"ocr_tokens_with_conf","ocr_text"}
    nodes=[node for node in tree.body if isinstance(node,ast.FunctionDef) and node.name in wanted]
    assert {node.name for node in nodes}==wanted
    namespace={"Image":Image,"ImageOps":ImageOps,"pytesseract":pytesseract,"re":re}
    module=ast.Module(body=nodes,type_ignores=[])
    exec(compile(ast.fix_missing_locations(module),str(WORKER),"exec"),namespace)
    return namespace["ocr_text"]

def main():
    ocr_text=load_ocr()
    image=Image.new("RGB",(1800,1200),"white")
    draw=ImageDraw.Draw(image)
    font=ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",88)
    draw.text((100,120),"FOOD LIBRARY",font=font,fill=(0,0,0))
    draw.text((720,520),"VISHALAM",font=font,fill=(20,20,20))
    draw.text((120,940),"VISHALAM",font=font,fill=(40,40,40))
    tokens={str(token).casefold() for token in ocr_text(image)}
    assert "food" in tokens and "library" in tokens, f"FOOD LIBRARY text missed: {tokens}"
    assert "vishalam" in tokens, f"VISHALAM watermark missed: {tokens}"

    aggregator=AGGREGATOR.read_text(encoding="utf-8")
    workflow=WORKFLOW.read_text(encoding="utf-8")
    assert "IMAGE THUMBNAIL SUPPRESSED" in aggregator
    assert '"public_gallery_image":False' in aggregator
    assert '"image_url":""' in aggregator
    assert 'gallery/images" gramsetu/status.json' not in workflow
    assert "visual-review-evidence" in workflow
    # Browser-decode rejection must override the stale automated SKU pass and every shared reference.
    bad_source="../parallel-image-factory-v3/runs/47841140505/gallery/images/CRAFT-0035.webp"
    index=json.loads(Path("gramsetu/marketplace/catalogue-image-index-v1.json").read_text(encoding="utf-8"))
    review=json.loads(Path("gramsetu/marketplace/image-review-manifest.json").read_text(encoding="utf-8"))
    assert bad_source in index.get("decode_rejected_source_paths", [])
    assert bad_source in review.get("decode_rejected_source_paths", [])
    assert all(r.get("primary_src") != bad_source and all(s.get("src") != bad_source for s in r.get("sources", [])) for r in index.get("records", []))
    for product_id in ("CRAFT-0035", "CRAFT-0078"):
        record=next((r for r in index.get("records", []) if r.get("id")==product_id), None)
        assert record and record.get("image_type")=="GENERATED_CATEGORY_ILLUSTRATION" and record.get("sources")==[], f"{product_id} must use an honest placeholder until a browser-decodable exact photo exists"
    assert not Path("gramsetu/parallel-image-factory-v3/runs/47841140505/gallery/images/CRAFT-0035.webp").exists(), "Decode-rejected WebP must not remain publicly published"
    print("V2.9 visual gate PASS: multipass OCR detects FOOD LIBRARY/VISHALAM; public gallery suppresses unreviewed thumbnails.")

if __name__=="__main__":
    main()
