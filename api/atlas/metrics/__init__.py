"""Compute shares and changes before rounding to display or wire precision."""

from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal, localcontext

from atlas.repository import Reader
from atlas.schemas import Observation, Reason, Series, SeriesQuery, SeriesRow


@dataclass(frozen=True)
class Ratio:
    partner: Decimal
    world: Decimal

    def percent(self, baseline: "Ratio | None" = None) -> Decimal:
        # Cross-multiply before dividing so cancellation cannot move a half tie.
        # Two NUMERIC(24,2) operands give at most 48 significant product digits.
        with localcontext() as ctx:
            ctx.prec = 110
            numerator, denominator = self.partner, self.world
            if baseline is not None:
                numerator = (
                    self.partner * baseline.world - baseline.partner * self.world
                )
                denominator *= baseline.world
            return 100 * numerator / denominator


def rounded(value: Decimal, places: int) -> str:
    result = value.quantize(Decimal(1).scaleb(-places), rounding=ROUND_HALF_UP)
    return format(result if result else abs(result), "f")


def display(value: Decimal) -> str:
    return rounded(value, 1)


def ratio(
    partner: Observation | None, world: Observation | None
) -> tuple[Ratio | None, Reason | None]:
    if partner is None:
        return None, "missing_partner"
    if partner.usd is None:
        return (
            None,
            "suppressed_partner"
            if partner.reason == "suppressed"
            else "unavailable_partner",
        )
    if world is None:
        return None, "missing_world"
    if world.usd is None:
        return (
            None,
            "suppressed_world" if world.reason == "suppressed" else "unavailable_world",
        )
    total = Decimal(world.usd)
    if not total:
        return None, "zero_world"
    return Ratio(Decimal(partner.usd), total), None


def series(reader: Reader, query: SeriesQuery) -> Series:
    release = reader.release
    if release.id != query.release_id:
        raise ValueError("Release mismatch")
    codes = query.partners.split(",")
    if not all(reader.supports(query.reporter, code) for code in codes):
        raise ValueError("Unsupported reporter or partner")
    rows = []
    years = range(query.start, query.end + 1)
    # Every partner shares the reporter's world total for a year: read it once.
    worlds = {year: reader.observation(query.reporter, "WLD", year) for year in years}
    for code in codes:
        baseline = None
        for year in years:
            partner = reader.observation(query.reporter, code, year)
            world = worlds[year]
            current, reason = ratio(partner, world)
            if year == query.start:
                baseline = current
            share = delta = None
            if current is not None:
                share = current.percent()
                if baseline is None:
                    reason = "missing_start"
                else:
                    delta = current.percent(baseline)
            rows.append(
                SeriesRow(
                    reporter=query.reporter,
                    partner=code,
                    year=year,
                    partner_usd=partner.usd if partner else None,
                    world_usd=world.usd if world else None,
                    partner_ref=partner.source_id if partner else None,
                    world_ref=world.source_id if world else None,
                    # Round each precision independently from the same ratio.
                    share_pct=rounded(share, 6) if share is not None else None,
                    delta_pp=rounded(delta, 6) if delta is not None else None,
                    share_pct_display=display(share) if share is not None else None,
                    delta_pp_display=display(delta) if delta is not None else None,
                    reason=reason,
                )
            )
    return Series(release=release, unit="USD", rows=rows)
