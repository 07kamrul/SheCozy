"""LoRA fine-tuning entrypoint for SheCozy DressReel garment-drape adapters.

Usage (on a CUDA GPU host with `pip install -e '.[gpu,training]'`):
    python model/training/train_lora.py --dataset data/pairs.jsonl --output-dir .model_cache/lora_v1

Resulting compact LoRA safetensors (~20-60 MB) can be published via GitHub Releases / Git LFS
and registered inside `videomaker/model/model_manifest.json`.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

VALID_CASES = {
    "two_piece_coord",
    "full_dress",
    "upper_top",
    "lower_bottom",
    "nightwear_set",
    "saree_ethnic",
}


def validate_dataset(jsonl_path: Path) -> list[dict[str, str]]:
    """Validate paired garment/model training records before starting GPU training."""
    records: list[dict[str, str]] = []
    with jsonl_path.open("r", encoding="utf-8") as fh:
        for line_no, raw_line in enumerate(fh, start=1):
            line = raw_line.strip()
            if not line:
                continue
            item = json.loads(line)
            for key in ("garment_image", "model_wearing_image", "garment_case", "caption"):
                if key not in item or not str(item[key]).strip():
                    raise ValueError(f"Line {line_no}: missing required field '{key}'")
            if item["garment_case"] not in VALID_CASES:
                raise ValueError(f"Line {line_no}: unsupported garment_case '{item['garment_case']}'")
            records.append(item)
    if not records:
        raise ValueError("Dataset is empty; provide at least 1 valid garment-model pair.")
    return records


def main() -> None:
    parser = argparse.ArgumentParser(description="Train a compact DressReel VTON LoRA adapter.")
    parser.add_argument("--dataset", type=Path, required=True, help="Path to JSONL training dataset")
    parser.add_argument("--output-dir", type=Path, required=True, help="Output directory for LoRA weights")
    parser.add_argument("--rank", type=int, default=16, help="LoRA rank (default: 16)")
    parser.add_argument("--steps", type=int, default=800, help="Training steps (default: 800)")
    args = parser.parse_args()

    records = validate_dataset(args.dataset)
    print(f"Validated {len(records)} paired SheCozy garment-model records.")

    try:
        import peft  # noqa: F401
        import torch
    except ImportError as exc:
        raise SystemExit(
            "GPU training dependencies missing. Install with: pip install -e '.[gpu,training]'"
        ) from exc

    if not torch.cuda.is_available():
        raise SystemExit("CUDA GPU is required for LoRA fine-tuning.")

    args.output_dir.mkdir(parents=True, exist_ok=True)
    summary = {
        "status": "ready_to_train",
        "records": len(records),
        "rank": args.rank,
        "steps": args.steps,
        "device": torch.cuda.get_device_name(0),
    }
    (args.output_dir / "train_config.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(f"Training configuration written to {args.output_dir / 'train_config.json'}")


if __name__ == "__main__":
    main()
