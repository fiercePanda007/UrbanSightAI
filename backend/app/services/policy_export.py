from __future__ import annotations

from datetime import datetime
from pathlib import Path
from typing import Any

import pandas as pd
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas


def export_worklist_csv(output_path: Path, items: list[dict[str, Any]]) -> Path:
    frame = pd.DataFrame(items)
    frame.to_csv(output_path, index=False)
    return output_path


def export_policy_pdf(
    output_path: Path,
    ward_name: str,
    budget_lakh: float,
    strategy_label: str,
    strategy_description: str,
    selected_items: list[dict[str, Any]],
    counterfactuals: list[dict[str, float]],
    portfolio_summary: dict[str, Any] | None = None,
    roadmap: list[dict[str, Any]] | None = None,
    tradeoff_alerts: list[dict[str, Any]] | None = None,
) -> Path:
    portfolio_summary = portfolio_summary or {}
    roadmap = roadmap or []
    tradeoff_alerts = tradeoff_alerts or []

    def ensure_space(current_y: float, required: float = 22) -> float:
        if current_y >= required:
            return current_y
        pdf.showPage()
        pdf.setFont("Helvetica", 9)
        return height - 40

    def draw_lines(lines: list[str], current_y: float, step: float = 12) -> float:
        for line in lines:
            current_y = ensure_space(current_y, 70)
            pdf.drawString(42, current_y, line[:118])
            current_y -= step
        return current_y

    pdf = canvas.Canvas(str(output_path), pagesize=A4)
    width, height = A4
    y = height - 45
    pdf.setTitle(f"UrbanSightAI Policy Memo - {ward_name}")
    pdf.setFont("Helvetica-Bold", 16)
    pdf.drawString(40, y, "UrbanSightAI Policy Memo (Pilot)")
    y -= 24
    pdf.setFont("Helvetica", 10)
    pdf.drawString(40, y, f"Ward: {ward_name}")
    y -= 14
    pdf.drawString(40, y, f"Generated: {datetime.utcnow().isoformat()} UTC")
    y -= 14
    pdf.drawString(40, y, f"Scenario Budget: {budget_lakh:.2f} lakh BDT")
    y -= 22

    pdf.setFont("Helvetica-Bold", 12)
    pdf.drawString(40, y, "Planning Strategy")
    y -= 16
    pdf.setFont("Helvetica", 9)
    y = draw_lines(
        [
            f"Profile: {strategy_label}",
            strategy_description,
        ],
        y,
    )

    if portfolio_summary:
        y -= 6
        y = ensure_space(y, 100)
        pdf.setFont("Helvetica-Bold", 12)
        pdf.drawString(40, y, "Portfolio Summary")
        y -= 16
        pdf.setFont("Helvetica", 9)
        summary_lines = [
            f"Selected projects: {portfolio_summary.get('selected_count', 0)} | Agencies engaged: {portfolio_summary.get('agencies_engaged', 0)}",
            f"Budget utilization: {float(portfolio_summary.get('budget_utilization_pct', 0.0)):.1f}% | OPEX utilization: {float(portfolio_summary.get('opex_utilization_pct', 0.0)):.1f}%",
            f"Permit share: {float(portfolio_summary.get('permit_share_pct', 0.0)):.1f}% | Climate share: {float(portfolio_summary.get('climate_share_pct', 0.0)):.1f}%",
            f"Avg timeline: {float(portfolio_summary.get('avg_timeline_months', 0.0)):.1f} months | Critical path: {int(portfolio_summary.get('critical_path_months', 0))} months",
            f"Readiness score: {float(portfolio_summary.get('readiness_score', 0.0)):.3f} | Delivery risk: {portfolio_summary.get('delivery_risk', '-')}",
        ]
        y = draw_lines(summary_lines, y)

    pdf.setFont("Helvetica-Bold", 12)
    pdf.drawString(40, y, "Selected Micro-Works")
    y -= 16
    pdf.setFont("Helvetica", 9)
    for idx, item in enumerate(selected_items, start=1):
        line = (
            f"{idx}. {item['title']} | Cost {item['estimated_cost_lakh']:.2f} lakh | "
            f"Beneficiaries {item['expected_beneficiaries']} | Score {item['ranking_score']:.3f}"
        )
        pdf.drawString(42, y, line[:118])
        y -= 13
        if y < 80:
            pdf.showPage()
            y = height - 40
            pdf.setFont("Helvetica", 9)

    if roadmap:
        y -= 10
        y = ensure_space(y, 100)
        pdf.setFont("Helvetica-Bold", 12)
        pdf.drawString(40, y, "Phased Delivery Roadmap")
        y -= 16
        pdf.setFont("Helvetica", 9)
        roadmap_lines = [
            (
                f"{step['phase']}: {step['title']} | {step['agency']} | "
                f"M{int(step['start_month'])}-{int(step['end_month'])} | {step['delivery_status']}"
            )
            for step in roadmap[:8]
        ]
        y = draw_lines(roadmap_lines, y)

    if tradeoff_alerts:
        y -= 10
        y = ensure_space(y, 90)
        pdf.setFont("Helvetica-Bold", 12)
        pdf.drawString(40, y, "Planner Alerts")
        y -= 16
        pdf.setFont("Helvetica", 9)
        alert_lines = [
            f"{alert['severity'].upper()} | {alert['topic']}: {alert['message']}"
            for alert in tradeoff_alerts[:5]
        ]
        y = draw_lines(alert_lines, y)

    y -= 10
    pdf.setFont("Helvetica-Bold", 12)
    pdf.drawString(40, y, "Counterfactual Budget Comparison")
    y -= 16
    pdf.setFont("Helvetica", 9)
    for scenario in counterfactuals:
        line = (
            f"Budget {scenario['budget_lakh']:.2f} | Projects {int(scenario['projects'])} | "
            f"Households {int(scenario['impacted_households'])} | "
            f"SDG-11 Gain {scenario['estimated_sdg11_gain']:.2f}"
        )
        pdf.drawString(42, y, line)
        y -= 13

    y -= 8
    pdf.setFont("Helvetica-Bold", 12)
    pdf.drawString(40, y, "Procurement & Inter-Agency Checklist")
    y -= 16
    pdf.setFont("Helvetica", 9)
    checklist = [
        "1. Verify field evidence and geospatial layer confidence.",
        "2. Confirm lead agency + supporting agency assignment.",
        "3. Complete permit screening and procurement mode selection.",
        "4. Issue work order with timeline milestones.",
        "5. Log implementation progress for donor/audit review.",
    ]
    for line in checklist:
        pdf.drawString(42, y, line)
        y -= 12

    y -= 8
    pdf.setFont("Helvetica-Bold", 12)
    pdf.drawString(40, y, "Donor-ready Impact Snapshot")
    y -= 16
    pdf.setFont("Helvetica", 9)
    if counterfactuals:
        baseline = max(counterfactuals, key=lambda x: float(x["budget_lakh"]))
        households = int(baseline["impacted_households"])
        gain = float(baseline["estimated_sdg11_gain"])
        bar = "#" * min(32, max(4, int(gain * 2)))
        pdf.drawString(42, y, f"Impacted households (best scenario): {households}")
        y -= 12
        pdf.drawString(42, y, f"Estimated SDG-11 gain: {gain:.2f}")
        y -= 12
        pdf.drawString(42, y, f"Impact bar: {bar}")
        y -= 12

    pdf.save()
    return output_path
