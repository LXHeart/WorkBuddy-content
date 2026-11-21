#!/usr/bin/env python3
"""Validate one frozen visual batch and derive an index; never infer a verdict."""

import argparse
import hashlib
import json
from pathlib import Path


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def nonempty(value, label):
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{label}: expected a nonempty string")
    return value


def image_path(value):
    path = Path(nonempty(value, "image file"))
    if not path.is_absolute():
        raise ValueError(f"image path must be absolute: {path}")
    return path.resolve(strict=True)


def verify_image(item):
    path = image_path(item.get("file"))
    expected = nonempty(item.get("imageSha256"), "dispatch imageSha256")
    actual = sha256(path.read_bytes())
    if actual != expected:
        raise ValueError(f"image differs from dispatch: {path}")
    return {"file": str(path), "imageSha256": actual}


def build_index(manifest_path, responses_path):
    manifest_path = Path(manifest_path).resolve(strict=True)
    responses_path = Path(responses_path).resolve(strict=True)
    manifest_bytes = manifest_path.read_bytes()
    response_bytes = responses_path.read_bytes()
    manifest = json.loads(manifest_bytes)
    if not isinstance(manifest, dict) or manifest.get("schema") != 1:
        raise ValueError("expected a schema=1 batch manifest")
    for field in ("batchId", "baseline", "reader", "imageChannel"):
        nonempty(manifest.get(field), field)
    criteria = manifest.get("criteria")
    if not isinstance(criteria, list) or not criteria:
        raise ValueError("criteria must be a nonempty list")
    expected = {}
    image_files = set()
    for criterion in criteria:
        if not isinstance(criterion, dict):
            raise ValueError("criterion must be an object")
        case_id = nonempty(criterion.get("caseId"), "caseId")
        if case_id in expected:
            raise ValueError(f"duplicate dispatch caseId: {case_id}")
        for field in ("criterion", "expectedSource", "captureSource"):
            nonempty(criterion.get(field), field)
        image = verify_image(criterion)
        references = criterion.get("references", [])
        if not isinstance(references, list) or any(not isinstance(x, dict) for x in references):
            raise ValueError(f"{case_id}: references must be a list of image objects")
        reference_images = [verify_image(item) for item in references]
        image_files.update(item["file"] for item in [image, *reference_images])
        expected[case_id] = (criterion, image, reference_images)
    if len(image_files) > 8:
        raise ValueError("a visual batch may contain at most 8 distinct images, including references")

    responses = {}
    for line_no, line in enumerate(response_bytes.decode("utf-8").splitlines(), 1):
        if not line.strip():
            continue
        response = json.loads(line)
        if not isinstance(response, dict):
            raise ValueError(f"response line {line_no}: expected an object")
        case_id = nonempty(response.get("caseId"), "response caseId")
        if case_id in responses or case_id not in expected:
            raise ValueError(f"duplicate or unexpected response caseId: {case_id}")
        if response.get("verdict") not in ("pass", "fail", "inconclusive"):
            raise ValueError(f"{case_id}: invalid verdict")
        nonempty(response.get("evidence"), f"{case_id} evidence")
        if str(image_path(response.get("file"))) != expected[case_id][1]["file"]:
            raise ValueError(f"{case_id}: response image does not match dispatch")
        responses[case_id] = (response, line_no)
    if responses.keys() != expected.keys():
        raise ValueError(f"missing responses: {sorted(expected.keys() - responses.keys())}")

    rows = []
    response_hash = sha256(response_bytes)
    for case_id, (criterion, image, reference_images) in expected.items():
        response, line_no = responses[case_id]
        rows.append({
            "caseId": case_id, **image, "references": reference_images,
            "verdict": response["verdict"], "evidence": response["evidence"],
            "expectedSource": criterion["expectedSource"],
            "captureSource": criterion["captureSource"],
            "responseFile": str(responses_path), "responseLine": line_no,
            "responseSha256": response_hash,
        })
    return {
        "schema": 1, "kind": "derived-visual-index",
        "batchId": manifest["batchId"], "baseline": manifest["baseline"],
        "reader": manifest["reader"], "imageChannel": manifest["imageChannel"],
        "manifestFile": str(manifest_path), "manifestSha256": sha256(manifest_bytes),
        "verificationBoundary": "File identity and response mapping only; not pixel-reading or business acceptance proof.",
        "criteria": rows,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", required=True, type=Path)
    parser.add_argument("--responses", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    try:
        result = build_index(args.manifest, args.responses)
        encoded = json.dumps(result, ensure_ascii=False, indent=2) + "\n"
        # Validate everything before opening the destination; never overwrite evidence.
        with args.output.open("x", encoding="utf-8") as stream:
            stream.write(encoded)
    except (OSError, ValueError, TypeError) as exc:
        parser.exit(1, f"visual_index: {exc}\n")
    print(f"Indexed {len(result['criteria'])} criteria: {args.output}")


if __name__ == "__main__":
    main()
