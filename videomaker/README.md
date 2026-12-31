# SheCozy VideoMaker — Hybrid AI Virtual Try-On & Multi-Dress Reel Studio

Turns any garment photo (hanger, flat-lay, or mannequin) + a natural-language instruction (Bangla or English) into a narrated MP4 reel where a studio female model wears the dress across multiple angles.

## GitHub-Versioned Model (`model/`)

Everything needed to reproduce and evolve the **SheCozy DressReel v1** model is stored in GitHub under `videomaker/model/`:
- `model_manifest.json` — Pinned Hugging Face VTON weights (`CatVTON` / `IDM-VTON`), allowlisted cloud VTON endpoints, and studio avatar registry.
- `garment_cases.yaml` — 6 dress categories (`two_piece_coord`, `full_dress`, `upper_top`, `lower_bottom`, `nightwear_set`, `saree_ethnic`) with VTON category mapping, camera choreography, and Bangla/English narration scripts.
- `avatars/` — 3 consistent South Asian studio model reference poses (`studio_front_full.png`, `studio_three_quarter.png`, `studio_upper_mid.png`).
- `vton_engine.py` — Hybrid router: uses **Local CUDA GPU (`CatVTON`)** when available, or seamlessly falls back to **Cloud VTON** (`FASHN AI`, `Replicate IDM-VTON`, or `Hugging Face Space`) on CPU-only machines.
- `quality_gate.py` — Post-VTON resolution, variance, and garment-color preservation checks.
- `training/` — LoRA dataset schema & fine-tuning entrypoint for compact SheCozy garment adapters.

> **Why base weights aren't committed directly**: Base diffusion weights are 5–18 GB (exceeding GitHub's 100 MB file limit). They are pinned in `model_manifest.json` and auto-cached in `.model_cache/` (git-ignored) on GPU hosts.

## Quick Start

1. Copy `.env.example` to `.env`:
   - On a **CPU machine**: set `VM_FASHN_API_KEY` (recommended) or `VM_REPLICATE_API_TOKEN` or `VM_HF_TOKEN` + `VM_HF_VTON_URL`.
   - On a **CUDA GPU machine**: install GPU extras (`pip install -e '.[gpu,voice]'`) and leave `VM_VTON_BACKEND=auto`.
2. Start the server from `videomaker/`:
   ```bash
   uvicorn app.main:app --host 127.0.0.1 --port 8010
   ```
3. Open `http://127.0.0.1:8010` in your browser.

## Verification & Multi-Dress Tests

```bash
ruff check app model tests scripts
pytest -q --cov=app --cov=model --cov-report=term --cov-fail-under=80
python scripts/verify_all_cases.py --backend mock
```
