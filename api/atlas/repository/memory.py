from collections.abc import Iterable
from decimal import Decimal

from atlas.schemas import Observation, Release, Source


class MemoryReader:
    """Validate once and isolate stored records from changes by callers."""

    def __init__(
        self,
        release: Release,
        coverage: Iterable[tuple[str, str]],
        sources: Iterable[Source],
        observations: Iterable[Observation],
    ) -> None:
        self._release = release.model_copy(deep=True)
        self._coverage = frozenset(coverage)
        reporters = {reporter for reporter, _ in self._coverage}
        self._sources: dict[str, Source] = {}
        self._rows: dict[tuple[str, str, int], Observation] = {}
        for source in sources:
            if source.release_id != release.id or source.id in self._sources:
                raise ValueError("Mismatched or duplicate source")
            self._sources[source.id] = source.model_copy(deep=True)
        for row in observations:
            if row.release_id != release.id or row.source_id not in self._sources:
                raise ValueError("Unresolved source for this release")
            if not self.supports(row.reporter, row.partner) and not (
                row.partner == "WLD" and row.reporter in reporters
            ):
                raise ValueError("Unsupported reporter or partner")
            key = (row.reporter, row.partner, row.year)
            if key in self._rows:
                raise ValueError("Duplicate observation")
            self._rows[key] = row.model_copy(deep=True)

        for row in self._rows.values():
            world = self._rows.get((row.reporter, "WLD", row.year))
            if (
                row.usd is not None
                and world is not None
                and world.usd is not None
                and Decimal(row.usd) > Decimal(world.usd)
            ):
                raise ValueError("Partner exceeds world total")

    @property
    def release(self) -> Release:
        return self._release.model_copy(deep=True)

    def supports(self, reporter: str, partner: str) -> bool:
        return (reporter, partner) in self._coverage

    def observation(self, reporter: str, partner: str, year: int) -> Observation | None:
        row = self._rows.get((reporter, partner, year))
        return row.model_copy(deep=True) if row else None

    def source(self, source_id: str) -> Source:
        return self._sources[source_id].model_copy(deep=True)

    def observations(self) -> list[Observation]:
        return [row.model_copy(deep=True) for row in self._rows.values()]

    def sources(self) -> list[Source]:
        return [self.source(key) for key in self._sources]
