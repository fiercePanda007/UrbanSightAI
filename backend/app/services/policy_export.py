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
    selected_items: list[dict[str, Any]],
    counterfactuals: list[dict[str, float]],
) -> Path:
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
