"""Stelline v1 wire types and internal capture records."""

from datetime import timedelta
from typing import Annotated, Literal, Self

from pydantic import (
    AfterValidator,
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    HttpUrl,
    field_validator,
    model_validator,
)

Id = Annotated[str, Field(min_length=1, pattern=r"^\S+$")]
Code = Annotated[str, Field(pattern=r"^[A-Z]{3}$")]
Year = Annotated[int, Field(ge=2010, le=2023)]
Digest = Annotated[str, Field(pattern=r"^[a-f0-9]{64}$")]
Money = Annotated[str, Field(pattern=r"^(0|[1-9][0-9]{0,21})\.[0-9]{2}$")]
Percent = Annotated[str, Field(pattern=r"^(100\.000000|[0-9]{1,2}\.[0-9]{6})$")]
Points = Annotated[str, Field(pattern=r"^-?(100\.000000|[0-9]{1,2}\.[0-9]{6})$")]
Missing = Literal["missing", "suppressed", "unavailable"]
Reason = Literal[
    "missing_partner",
    "missing_world",
    "zero_world",
    "suppressed_partner",
    "suppressed_world",
    "unavailable_partner",
    "unavailable_world",
    "missing_start",
]


def require_utc(value: AwareDatetime) -> AwareDatetime:
    if value.utcoffset() != timedelta(0):
        raise ValueError("Expected a UTC timestamp")
    return value


def selectable(code: str) -> str:
    if code == "WLD":
        raise ValueError("WLD is an aggregate")
    return code


Utc = Annotated[AwareDatetime, AfterValidator(require_utc)]
CountryCode = Annotated[Code, AfterValidator(selectable)]


class Model(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Country(Model):
    code: CountryCode
    name: str
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)


class Release(Model):
    id: Id
    mode: Literal["synthetic", "observed"]
    provider: str
    fetched_at: Utc
    published_at: Utc | None
    manifest_sha256: Digest
    adapter_version: str
    status: Literal["staged", "published", "retired"]


class PublicSource(Model):
    id: Id
    release_id: Id
    public_url: HttpUrl | None
    retrieved_at: Utc
    content_sha256: Digest
    license_note: str

    @field_validator("public_url")
    @classmethod
    def sanitized(cls, url: HttpUrl | None) -> HttpUrl | None:
        if url and (url.username or url.password or url.query or url.fragment):
            raise ValueError(
                "Use a public landing page without credentials or parameters"
            )
        return url


class Source(PublicSource):
    redacted_query: str
    local_object_ref: str


class Observation(Model):
    release_id: Id
    reporter: CountryCode
    partner: Code
    year: Year
    usd: Money | None
    source_id: Id
    row_key: Id
    flags: list[str]
    reason: Literal["suppressed", "unavailable"] | None

    @model_validator(mode="after")
    def valid_record(self) -> Self:
        if self.partner == self.reporter:
            raise ValueError("Partner must differ from reporter")
        if (self.usd is None) != (self.reason is not None):
            raise ValueError("A null amount requires a reason and vice versa")
        return self


class CatalogQuery(Model):
    release_id: Id | None = None


class SeriesQuery(Model):
    release_id: Id
    reporter: CountryCode
    partners: str = Field(pattern=r"^[A-Z]{3}(,[A-Z]{3}){0,4}$")
    start: Year
    end: Year

    @field_validator("partners")
    @classmethod
    def canonical(cls, value: str) -> str:
        codes = value.split(",")
        if "WLD" in codes or len(set(codes)) != len(codes):
            raise ValueError("Select distinct countries")
        return ",".join(sorted(codes))

    @model_validator(mode="after")
    def valid_range(self) -> Self:
        if self.start > self.end:
            raise ValueError("Start must not exceed end")
        if self.reporter in self.partners.split(","):
            raise ValueError("Reporter cannot be a partner")
        return self


class EvidenceQuery(Model):
    release_id: Id
    reporter: CountryCode
    partner: CountryCode
    year: Year

    @model_validator(mode="after")
    def valid_pair(self) -> Self:
        if self.partner == self.reporter:
            raise ValueError("Partner must differ from reporter")
        return self


class Coverage(Model):
    reporter: Country
    partners: list[Country]
    years: list[Year]


class Catalog(Model):
    default_release_id: Id
    release: Release
    releases: list[Release]
    coverage: list[Coverage]
    sources: list[PublicSource]


class SeriesRow(Model):
    reporter: CountryCode
    partner: CountryCode
    year: Year
    partner_usd: Money | None
    world_usd: Money | None
    share_pct: Percent | None
    delta_pp: Points | None
    share_pct_display: (
        Annotated[str, Field(pattern=r"^(100\.0|[0-9]{1,2}\.[0-9])$")] | None
    )
    delta_pp_display: (
        Annotated[str, Field(pattern=r"^-?(100\.0|[0-9]{1,2}\.[0-9])$")] | None
    )
    reason: Reason | None
    partner_ref: Id | None
    world_ref: Id | None

    @model_validator(mode="after")
    def valid_metrics(self) -> Self:
        if self.partner == self.reporter:
            raise ValueError("Partner must differ from reporter")
        if self.partner_usd is None:
            if self.reason not in (
                "missing_partner",
                "suppressed_partner",
                "unavailable_partner",
            ):
                raise ValueError("Expected a partner gap reason")
        elif self.world_usd is None:
            if self.reason not in (
                "missing_world",
                "suppressed_world",
                "unavailable_world",
            ):
                raise ValueError("Expected a world gap reason")
        elif self.world_usd == "0.00":
            if self.reason != "zero_world":
                raise ValueError("Expected zero_world")
        elif self.share_pct is None:
            raise ValueError("Complete inputs require a share")
        if (self.share_pct is None) != (self.share_pct_display is None) or (
            self.delta_pp is None
        ) != (self.delta_pp_display is None):
            raise ValueError("Display values must match metric availability")
        if self.share_pct is None:
            if self.reason in (None, "missing_start") or self.delta_pp is not None:
                raise ValueError("A gap requires a reason and null delta")
        elif self.partner_usd is None or self.world_usd in (None, "0.00"):
            raise ValueError("Share requires both amounts and a positive denominator")
        elif self.reason != ("missing_start" if self.delta_pp is None else None):
            raise ValueError("A missing change requires missing_start")
        if self.partner_usd is not None and not self.partner_ref:
            raise ValueError("Missing partner source")
        if self.world_usd is not None and not self.world_ref:
            raise ValueError("Missing world source")
        return self


class Series(Model):
    release: Release
    unit: Literal["USD"]
    rows: list[SeriesRow]

    @model_validator(mode="after")
    def ordered(self) -> Self:
        keys = [(row.partner, row.year) for row in self.rows]
        if keys != sorted(set(keys)) or len({row.reporter for row in self.rows}) > 1:
            raise ValueError(
                "Expected one reporter and unique ordered partner/year rows"
            )
        return self


class EvidenceItem(Model):
    code: Code
    usd: Money | None
    source_id: Id | None
    flags: list[str]
    reason: Missing | None


class Evidence(Model):
    release: Release
    reporter: CountryCode
    year: Year
    partner: EvidenceItem
    world: EvidenceItem
    sources: list[PublicSource]
    method: str

    @model_validator(mode="after")
    def resolve_sources(self) -> Self:
        if self.world.code != "WLD" or self.partner.code in ("WLD", self.reporter):
            raise ValueError("Expected a distinct supplier and WLD")
        ids = {source.id for source in self.sources}
        if len(ids) != len(self.sources) or any(
            source.release_id != self.release.id for source in self.sources
        ):
            raise ValueError("Expected unique sources for the selected release")
        for item in (self.partner, self.world):
            if (item.usd is None) != (item.reason is not None):
                raise ValueError("Only null amounts require a reason")
            if item.reason == "missing":
                if item.source_id is not None:
                    raise ValueError("Absent rows have no source")
            elif item.source_id not in ids:
                raise ValueError("Unresolved source")
        return self


class Error(Model):
    code: str
    message: str
    field: str | None
    request_id: Id


class Health(Model):
    status: Literal["ok"]


class Ready(Model):
    status: Literal["ready"]
    release_id: Id
