"""Read a single pinned snapshot, independent of its storage backend."""

from typing import Protocol

from atlas.schemas import Observation, Release, Source


class Reader(Protocol):
    @property
    def release(self) -> Release: ...

    def supports(self, reporter: str, partner: str) -> bool: ...

    def observation(
        self, reporter: str, partner: str, year: int
    ) -> Observation | None: ...

    def source(self, source_id: str) -> Source: ...
