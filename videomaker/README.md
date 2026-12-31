# SheCozy VideoMaker — Hybrid AI Virtual Try-On & Multi-Dress Reel Studio

Turns any garment photo (hanger, flat-lay, or mannequin) + a natural-language instruction (Bangla or English) into a narrated MP4 reel where a studio female model wears the dress across multiple angles.

## GitHub-Versioned Model (`model/`)

Everything needed to reproduce and evolve the **SheCozy DressReel v1** model is stored in GitHub under `videomaker/model/`:
- `model_manifest.json` — Pinned Hugging Face VTON weights (`CatVTON` / `IDM-VTON`), allowlisted cloud VTON endpoints, and studio avatar registry.
- `garment_cases.yaml` — 11 garment types with VTON category mapping, camera choreography, and Bangla/English narration scripts:
  - Clothes, shown on the studio model: `two_piece_coord`, `full_dress`, `upper_top`, `lower_bottom`, `nightwear_set`, `saree_ethnic`.
  - Underwear, only ever shown on a display card made on this server: `inner_bra`, `inner_panty_brief`, `inner_lingerie_set`, `inner_shapewear`, `inner_camisole_slip`.
- `avatars/` — 3 consistent South Asian studio model reference poses (`studio_front_full.png`, `studio_three_quarter.png`, `studio_upper_mid.png`).
- `vton_engine.py` — Router: uses the first **cloud provider** with a key (`FASHN AI`, `Replicate IDM-VTON` or `Hugging Face Space`), or else the built-in studio on this server. The local GPU engine (`CatVTON`) is not ready and is never chosen: it does not use the garment photo yet.
- `quality_gate.py` — Post-VTON resolution, variance, and garment-color preservation checks.
- `training/` — LoRA dataset schema & fine-tuning entrypoint for compact SheCozy garment adapters.

> **Why base weights aren't committed directly**: Base diffusion weights are 5–18 GB (exceeding GitHub's 100 MB file limit). They are pinned in `model_manifest.json` to one exact version, for the GPU engine that is not ready yet.

## Quick Start

1. Copy `.env.example` to `.env`:
   - For pictures from a provider: set `VM_FASHN_API_KEY` (recommended) or `VM_REPLICATE_API_TOKEN` or `VM_HF_TOKEN` + `VM_HF_VTON_URL`. Photos of clothes are then sent there.
   - Without a key the built-in studio makes the pictures, and photos stay on this server.
2. Start the server from `videomaker/`:
   ```bash
   python -m app
   ```
3. Open `http://127.0.0.1:8010` in your browser.

## Verification & Multi-Dress Tests

```bash
ruff check app model tests scripts
pytest -q --cov=app --cov=model --cov-report=term --cov-fail-under=80
python -m scripts.verify_all_cases --backend mock
```
