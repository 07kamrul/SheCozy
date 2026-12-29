"""Measure storefront API latency against a running server (read-only apart from product view counts).

    python -m scripts.bench_api --base-url http://localhost:8000

"repeat" rows request the same URL again and again (what a warm cache serves). "unique" rows use a new
URL each time, so they show the cost of a cache miss. For product detail and related that holds only on a
freshly started server, because the same products are visited on every run.
"""

import argparse
import asyncio
import itertools
import statistics
import time
from collections.abc import Callable, Iterator
from dataclasses import dataclass

import httpx

API = "/api/v1"
PRICE_CEILING = 1_000_000
CONCURRENT_CLIENTS = 20


@dataclass(frozen=True)
class Result:
    name: str
    samples_ms: tuple[float, ...]
    size_bytes: int

    def percentile(self, pct: int) -> float:
        ordered = sorted(self.samples_ms)
        return ordered[min(len(ordered) - 1, round(pct / 100 * (len(ordered) - 1)))]

    def row(self) -> str:
        return (f"{self.name:<28}{statistics.median(self.samples_ms):>9.1f}{self.percentile(95):>9.1f}"
                f"{max(self.samples_ms):>9.1f}{self.size_bytes / 1024:>10.1f}")


async def _timed_get(client: httpx.AsyncClient, url: str) -> tuple[float, int]:
    started = time.perf_counter()
    response = await client.get(url)
    elapsed = (time.perf_counter() - started) * 1000
    response.raise_for_status()
    return elapsed, response.num_bytes_downloaded


async def _measure(client: httpx.AsyncClient, name: str, next_url: Callable[[], str], count: int) -> Result:
    timings = [await _timed_get(client, next_url()) for _ in range(count)]
    return Result(name, tuple(ms for ms, _ in timings), timings[-1][1])


async def _measure_concurrent(client: httpx.AsyncClient, name: str, url: str, count: int) -> Result:
    timings: list[tuple[float, int]] = []
    for _ in range(max(1, count // CONCURRENT_CLIENTS)):
        timings += await asyncio.gather(*(_timed_get(client, url) for _ in range(CONCURRENT_CLIENTS)))
    return Result(name, tuple(ms for ms, _ in timings), timings[-1][1])


async def _slugs(client: httpx.AsyncClient) -> list[str]:
    response = await client.get(f"{API}/products", params={"limit": 100})
    response.raise_for_status()
    slugs = [card["slug"] for card in response.json()["data"]]
    if not slugs:
        raise SystemExit("No active products on this server: load the catalog first")
    return slugs


async def run(base_url: str, count: int) -> list[Result]:
    nonce: Iterator[int] = itertools.count(PRICE_CEILING + int(time.time()) % PRICE_CEILING)
    async with httpx.AsyncClient(base_url=base_url, timeout=30) as client:
        slugs = await _slugs(client)
        slug, slug_cycle = slugs[0], itertools.cycle(slugs[1:] or slugs)
        repeated = {
            "home": f"{API}/home",
            "categories": f"{API}/categories",
            "products": f"{API}/products",
            "product detail": f"{API}/products/{slug}",
            "related": f"{API}/products/{slug}/related",
            "settings": f"{API}/settings/public",
        }
        results = []
        for name, url in repeated.items():
            await client.get(url)
            results.append(await _measure(client, f"{name} (repeat)", lambda u=url: u, count))
        unique = {
            "products (unique)": lambda: f"{API}/products?price_max={next(nonce)}",
            "product detail (unique)": lambda: f"{API}/products/{next(slug_cycle)}",
            "related (unique)": lambda: f"{API}/products/{next(slug_cycle)}/related",
        }
        for name, next_url in unique.items():
            results.append(await _measure(client, name, next_url, min(count, len(slugs))))
        results.append(await _measure_concurrent(client, f"products (x{CONCURRENT_CLIENTS} at once)",
                                                 f"{API}/products", count))
    return results


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--base-url", default="http://localhost:8000")
    parser.add_argument("--count", type=int, default=40, help="requests per row")
    args = parser.parse_args()
    results = asyncio.run(run(args.base_url, args.count))
    print(f"{'endpoint':<28}{'p50 ms':>9}{'p95 ms':>9}{'max ms':>9}{'wire KiB':>10}")
    for result in results:
        print(result.row())


if __name__ == "__main__":
    main()
