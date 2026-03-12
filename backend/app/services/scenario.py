from __future__ import annotations

from collections import Counter, defaultdict
from dataclasses import dataclass
from typing import Any

import numpy as np


UTILITY_WEIGHTS = {
    "impact_per_lakh": 0.30,
    "equity_need": 0.20,
    "urgency": 0.18,
    "feasibility": 0.12,
    "beneficiary_norm": 0.10,
    "prior_rank_norm": 0.10,
}

CATEGORY_BASE_TIMELINE = {
    "Drainage": 3.0,
    "Water": 5.0,
    "Waste": 2.0,
    "Road": 4.0,
    "Green": 4.0,
    "Public Safety": 2.5,
}

CATEGORY_OPEX_RATIO = {
    "Drainage": 0.08,
    "Water": 0.10,
    "Waste": 0.12,
    "Road": 0.06,
    "Green": 0.07,
    "Public Safety": 0.09,
}

CLIMATE_PRIORITY = {"Drainage", "Water", "Waste", "Green"}


@dataclass
class ScenarioConstraints:
    budget_lakh: float
    reserve_lakh: float
    investable_budget_lakh: float
    opex_cap_lakh: float
    target_timeline_months: float
    agency_capacity_per_agency: int
    permit_share_cap: float


def _safe_float(value: Any, default: float = 0.0) -> float:
    try:
        return float(value)
    except Exception:
        return default


def _safe_int(value: Any, default: int = 0) -> int:
    try:
        return int(value)
    except Exception:
        return default


def _priority_score(item: dict[str, Any]) -> float:
    if "utility_density" in item:
        return float(item["utility_density"])
    score = float(item.get("ranking_score", 0.0))
    cost = max(float(item.get("estimated_cost_lakh", 0.0)), 0.12)
    return score / cost


def _budget_constraints(budget_lakh: float) -> ScenarioConstraints:
    reserve_lakh = float(max(0.45, budget_lakh * 0.10))
    investable_budget = float(max(0.1, budget_lakh - reserve_lakh))
    opex_cap = float(max(0.3, budget_lakh * 0.22))
    target_timeline = 12.0 if budget_lakh <= 25 else 16.0
    agency_capacity = max(2, int(round(budget_lakh / 6.0)))
    return ScenarioConstraints(
        budget_lakh=float(budget_lakh),
        reserve_lakh=reserve_lakh,
        investable_budget_lakh=investable_budget,
        opex_cap_lakh=opex_cap,
        target_timeline_months=target_timeline,
        agency_capacity_per_agency=agency_capacity,
        permit_share_cap=0.42,
    )


def _enrich_items(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    if not items:
        return []

    max_impact = max(_safe_float(it.get("impact_per_lakh"), 0.0) for it in items)
    max_rank = max(_safe_float(it.get("ranking_score"), 0.0) for it in items)
    max_beneficiaries = max(_safe_int(it.get("expected_beneficiaries"), 0) for it in items)

    enriched: list[dict[str, Any]] = []
    for item in items:
        category = str(item.get("category", "Other"))
        agency = str(item.get("agency", "Unknown"))
        cost = max(_safe_float(item.get("estimated_cost_lakh"), 0.0), 0.12)
        impact_per_lakh = max(_safe_float(item.get("impact_per_lakh"), 0.0), 0.0)
        ranking = max(_safe_float(item.get("ranking_score"), 0.0), 0.0)
        beneficiaries = max(_safe_int(item.get("expected_beneficiaries"), 0), 0)
        feasibility = float(np.clip(_safe_float(item.get("feasibility"), 0.5), 0.0, 1.0))
        equity = float(np.clip(_safe_float(item.get("equity_need"), 0.5), 0.0, 1.0))
        urgency = float(np.clip(_safe_float(item.get("urgency"), 0.5), 0.0, 1.0))
        permit_required = bool(item.get("permit_required", False))

        base_timeline = CATEGORY_BASE_TIMELINE.get(category, 4.0)
        execution_months = (
            base_timeline
            + cost * 0.52
            + (1.6 if permit_required else 0.0)
            + max(0.0, 1.0 - feasibility) * 1.7
        )
        opex_lakh = cost * CATEGORY_OPEX_RATIO.get(category, 0.08)

        impact_norm = impact_per_lakh / max(max_impact, 1.0)
        rank_norm = ranking / max(max_rank, 1.0)
        beneficiary_norm = beneficiaries / max(max_beneficiaries, 1)
        climate_bonus = 0.08 if category in CLIMATE_PRIORITY else 0.0

        utility_score = (
            UTILITY_WEIGHTS["impact_per_lakh"] * impact_norm
            + UTILITY_WEIGHTS["equity_need"] * equity
            + UTILITY_WEIGHTS["urgency"] * urgency
            + UTILITY_WEIGHTS["feasibility"] * feasibility
            + UTILITY_WEIGHTS["beneficiary_norm"] * beneficiary_norm
            + UTILITY_WEIGHTS["prior_rank_norm"] * rank_norm
            + climate_bonus
        )
        utility_density = utility_score / (cost + 0.08)
        enriched.append(
            {
                **item,
                "category": category,
                "agency": agency,
                "estimated_cost_lakh": float(cost),
                "expected_beneficiaries": int(beneficiaries),
                "feasibility": feasibility,
                "equity_need": equity,
                "urgency": urgency,
                "permit_required": permit_required,
                "execution_months": float(round(execution_months, 2)),
                "opex_lakh": float(round(opex_lakh, 3)),
                "utility_score": float(round(utility_score, 6)),
                "utility_density": float(round(utility_density, 6)),
                "climate_bonus": float(round(climate_bonus, 4)),
                "impact_norm": float(round(impact_norm, 6)),
                "rank_norm": float(round(rank_norm, 6)),
                "beneficiary_norm": float(round(beneficiary_norm, 6)),
            }
        )
    return enriched


def _try_add_candidate(
    candidate: dict[str, Any],
    selected: list[dict[str, Any]],
    constraints: ScenarioConstraints,
    agency_counter: Counter[str],
    category_counter: Counter[str],
    skipped: defaultdict[str, int],
) -> bool:
    current_cost = sum(_safe_float(it.get("estimated_cost_lakh")) for it in selected)
    current_opex = sum(_safe_float(it.get("opex_lakh")) for it in selected)
    current_permit = sum(1 for it in selected if bool(it.get("permit_required")))
    current_timeline_sum = sum(_safe_float(it.get("execution_months")) for it in selected)

    candidate_cost = _safe_float(candidate.get("estimated_cost_lakh"))
    candidate_opex = _safe_float(candidate.get("opex_lakh"))
    candidate_agency = str(candidate.get("agency", "Unknown"))
    candidate_category = str(candidate.get("category", "Other"))
    candidate_permit = bool(candidate.get("permit_required", False))
    candidate_urgency = _safe_float(candidate.get("urgency"), 0.5)
    candidate_density = _safe_float(candidate.get("utility_density"))

    if current_cost + candidate_cost > constraints.investable_budget_lakh + 1e-9:
        skipped["budget"] += 1
        return False
    if current_opex + candidate_opex > constraints.opex_cap_lakh + 1e-9:
        skipped["opex"] += 1
        return False
    if agency_counter[candidate_agency] >= constraints.agency_capacity_per_agency:
        skipped["agency_capacity"] += 1
        return False

    next_count = len(selected) + 1
    next_permit_share = (current_permit + (1 if candidate_permit else 0)) / max(next_count, 1)
    if (
        candidate_permit
        and next_permit_share > constraints.permit_share_cap
        and candidate_urgency < 0.84
    ):
        skipped["permit_share"] += 1
        return False

    if len(selected) >= 2:
        current_share = category_counter[candidate_category] / max(len(selected), 1)
        if current_share > 0.58 and candidate_density < 0.78:
            skipped["category_concentration"] += 1
            return False

    next_timeline_avg = (
        current_timeline_sum + _safe_float(candidate.get("execution_months"))
    ) / max(next_count, 1)
    if (
        next_timeline_avg > constraints.target_timeline_months * 1.15
        and candidate_urgency < 0.80
    ):
        skipped["timeline"] += 1
        return False

    selected.append(candidate)
    agency_counter[candidate_agency] += 1
    category_counter[candidate_category] += 1
    return True


def _realworld_select(
    items: list[dict[str, Any]],
    budget_lakh: float,
) -> tuple[list[dict[str, Any]], ScenarioConstraints, dict[str, int]]:
    constraints = _budget_constraints(budget_lakh)
    if not items:
        return [], constraints, {}

    selected: list[dict[str, Any]] = []
    selected_ids: set[int] = set()
    agency_counter: Counter[str] = Counter()
    category_counter: Counter[str] = Counter()
    skipped: defaultdict[str, int] = defaultdict(int)

    priority_categories = {"Drainage", "Water", "Waste"}
    seed_candidates = sorted(
        [
            it
            for it in items
            if str(it.get("category")) in priority_categories and _safe_float(it.get("urgency")) >= 0.62
        ],
        key=_priority_score,
        reverse=True,
    )
    seeded_cat: set[str] = set()
    for candidate in seed_candidates:
        category = str(candidate.get("category"))
        if category in seeded_cat:
            continue
        if _try_add_candidate(
            candidate,
            selected=selected,
            constraints=constraints,
            agency_counter=agency_counter,
            category_counter=category_counter,
            skipped=skipped,
        ):
            selected_ids.add(_safe_int(candidate.get("id")))
            seeded_cat.add(category)
        if len(seeded_cat) >= 2:
            break

    for candidate in sorted(items, key=_priority_score, reverse=True):
        candidate_id = _safe_int(candidate.get("id"))
        if candidate_id in selected_ids:
            continue
        if _try_add_candidate(
            candidate,
            selected=selected,
            constraints=constraints,
            agency_counter=agency_counter,
            category_counter=category_counter,
            skipped=skipped,
        ):
            selected_ids.add(candidate_id)

    if len(selected) <= 3:
        # Relax category concentration and timeline constraints in small-budget edge cases.
        relaxed_permit_cap = min(0.56, constraints.permit_share_cap + 0.1)
        for candidate in sorted(items, key=_priority_score, reverse=True):
            candidate_id = _safe_int(candidate.get("id"))
            if candidate_id in selected_ids:
                continue
            current_cost = sum(_safe_float(it.get("estimated_cost_lakh")) for it in selected)
            current_opex = sum(_safe_float(it.get("opex_lakh")) for it in selected)
            current_permit = sum(1 for it in selected if bool(it.get("permit_required")))
            next_count = len(selected) + 1
            next_permit_share = (
                current_permit + (1 if bool(candidate.get("permit_required")) else 0)
            ) / max(next_count, 1)
            if current_cost + _safe_float(candidate.get("estimated_cost_lakh")) > constraints.investable_budget_lakh:
                continue
            if current_opex + _safe_float(candidate.get("opex_lakh")) > constraints.opex_cap_lakh:
                continue
            if next_permit_share > relaxed_permit_cap and _safe_float(candidate.get("urgency")) < 0.9:
                continue
            candidate_agency = str(candidate.get("agency", "Unknown"))
            if agency_counter[candidate_agency] >= constraints.agency_capacity_per_agency + 1:
                continue
            selected.append(candidate)
            agency_counter[candidate_agency] += 1
            category_counter[str(candidate.get("category", "Other"))] += 1
            selected_ids.add(candidate_id)

    return selected, constraints, dict(skipped)


def _selected_reasoning(
    selected: list[dict[str, Any]],
    ranked_items: list[dict[str, Any]],
) -> list[dict[str, object]]:
    if not selected:
        return []
    by_id_rank = {int(item["id"]): idx + 1 for idx, item in enumerate(ranked_items)}
    rows: list[dict[str, object]] = []
    for item in selected:
        reasons: list[str] = []
        if _safe_float(item.get("impact_norm")) >= 0.65:
            reasons.append("High impact-per-budget efficiency")
        if _safe_float(item.get("equity_need")) >= 0.70:
            reasons.append("Strong equity targeting")
        if _safe_float(item.get("urgency")) >= 0.70:
            reasons.append("Urgent risk-reduction need")
        if not bool(item.get("permit_required")):
            reasons.append("Low implementation friction (no permit)")
        if _safe_float(item.get("execution_months")) <= 8.0:
            reasons.append("Fits short municipal delivery timeline")
        if _safe_float(item.get("climate_bonus")) > 0:
            reasons.append("Climate-resilience co-benefit")
        if not reasons:
            reasons.append("Balanced multi-criteria utility under constraints")
        rows.append(
            {
                "intervention_id": int(item["id"]),
                "title": str(item["title"]),
                "category": str(item["category"]),
                "estimated_cost_lakh": float(item["estimated_cost_lakh"]),
                "expected_beneficiaries": int(item["expected_beneficiaries"]),
                "beneficiary_ci_low": int(item.get("beneficiary_ci_low", item["expected_beneficiaries"])),
                "beneficiary_ci_high": int(item.get("beneficiary_ci_high", item["expected_beneficiaries"])),
                "impact_per_lakh": float(item.get("impact_per_lakh", 0.0)),
                "utility_score": float(item.get("utility_score", 0.0)),
                "utility_density": float(item.get("utility_density", 0.0)),
                "execution_months": float(item.get("execution_months", 0.0)),
                "opex_lakh": float(item.get("opex_lakh", 0.0)),
                "cost_efficiency_rank": int(by_id_rank.get(int(item["id"]), 999)),
                "reasons": reasons,
            }
        )
    return rows


def simulate_policy_scenario(items: list[dict[str, Any]], budget_lakh: float) -> dict[str, Any]:
    enriched = _enrich_items(items)
    ranked = sorted(enriched, key=_priority_score, reverse=True)
    selected, constraints, skipped = _realworld_select(ranked, budget_lakh)

    used_budget = sum(_safe_float(it.get("estimated_cost_lakh")) for it in selected)
    used_opex = sum(_safe_float(it.get("opex_lakh")) for it in selected)
    permit_count = sum(1 for it in selected if bool(it.get("permit_required")))
    impacted_households = int(sum(_safe_int(it.get("expected_beneficiaries")) for it in selected) / 4.6)
    avg_timeline = float(
        np.mean([_safe_float(it.get("execution_months")) for it in selected]) if selected else 0.0
    )
    utility_sum = sum(_safe_float(it.get("utility_score")) for it in selected)
    climate_projects = sum(1 for it in selected if str(it.get("category")) in CLIMATE_PRIORITY)
    estimated_sdg11_gain = float(np.clip(utility_sum * 6.7 + climate_projects * 0.25, 0.0, 35.0))

    decision_basis = {
        "weight_impact_per_lakh": UTILITY_WEIGHTS["impact_per_lakh"],
        "weight_equity": UTILITY_WEIGHTS["equity_need"],
        "weight_urgency": UTILITY_WEIGHTS["urgency"],
        "weight_feasibility": UTILITY_WEIGHTS["feasibility"],
        "weight_beneficiaries": UTILITY_WEIGHTS["beneficiary_norm"],
        "weight_prior_rank": UTILITY_WEIGHTS["prior_rank_norm"],
        "reserve_lakh": round(constraints.reserve_lakh, 3),
        "investable_budget_lakh": round(constraints.investable_budget_lakh, 3),
        "opex_cap_lakh": round(constraints.opex_cap_lakh, 3),
        "used_opex_lakh": round(used_opex, 3),
        "target_timeline_months": round(constraints.target_timeline_months, 2),
        "avg_selected_timeline_months": round(avg_timeline, 2),
        "agency_capacity_per_agency": constraints.agency_capacity_per_agency,
        "permit_share_cap": round(constraints.permit_share_cap, 3),
        "selected_permit_share": round(permit_count / max(len(selected), 1), 3),
        "selected_count": len(selected),
        "skipped_due_budget": int(skipped.get("budget", 0)),
        "skipped_due_opex": int(skipped.get("opex", 0)),
        "skipped_due_agency_capacity": int(skipped.get("agency_capacity", 0)),
        "skipped_due_permit_share": int(skipped.get("permit_share", 0)),
        "skipped_due_timeline": int(skipped.get("timeline", 0)),
        "skipped_due_concentration": int(skipped.get("category_concentration", 0)),
    }

    return {
        "selected_projects": selected,
        "used_budget_lakh": round(used_budget, 3),
        "remaining_budget_lakh": round(max(0.0, budget_lakh - used_budget), 3),
        "impacted_households": impacted_households,
        "estimated_sdg11_gain": round(estimated_sdg11_gain, 3),
        "selection_method": (
            "real-world constrained utility knapsack "
            "(budget reserve, opex cap, permit share, agency capacity, timeline, category diversity)"
        ),
        "decision_basis": decision_basis,
        "selected_reasoning": _selected_reasoning(selected, ranked),
    }


def build_counterfactuals(items: list[dict[str, Any]], base_budget: float) -> list[dict[str, float]]:
    scenarios: list[dict[str, float]] = []
    for budget in [base_budget * 0.75, base_budget, base_budget * 1.30]:
        result = simulate_policy_scenario(items, budget)
        selected = result["selected_projects"]
        permit_share = (
            float(sum(1 for it in selected if bool(it.get("permit_required"))) / max(len(selected), 1))
            if selected
            else 0.0
        )
        avg_timeline = (
            float(np.mean([_safe_float(it.get("execution_months")) for it in selected]))
            if selected
            else 0.0
        )
        scenarios.append(
            {
                "budget_lakh": round(float(budget), 2),
                "used_budget_lakh": round(float(result["used_budget_lakh"]), 2),
                "projects": float(len(selected)),
                "impacted_households": float(int(result["impacted_households"])),
                "estimated_sdg11_gain": round(float(result["estimated_sdg11_gain"]), 2),
                "avg_timeline_months": round(avg_timeline, 2),
                "permit_share_pct": round(permit_share * 100.0, 2),
            }
        )
    return scenarios
