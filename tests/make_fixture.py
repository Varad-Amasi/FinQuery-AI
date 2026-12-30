from pathlib import Path

from reportlab.lib import colors
from reportlab.pdfgen.canvas import Canvas
from reportlab.platypus import Table, TableStyle

if __name__ == "__main__":
    folder = Path(__file__).resolve().parents[1] / "data/fixtures"
    c = Canvas(str(folder / "orchard.pdf"), invariant=1)
    c.setTitle("Orchard Foods training report")
    c.drawString(65, 770, "Orchard Foods | Synthetic classroom example")
    c.drawString(65, 730, "Distribution strategy")
    c.drawString(
        65, 705, "Orchard Foods opened rural distribution centres to shorten delivery times."
    )
    c.drawString(65, 680, "The company reduced spoilage by investing in refrigerated trucks.")
    c.showPage()
    c.drawString(65, 770, "Orchard Foods | Consolidated annual results (INR crore)")
    t = Table(
        [
            ["Particulars", "2025", "2024"],
            ["Revenue from operations", "120", "100"],
            ["Profit after tax", "18", "12"],
        ],
        colWidths=[210, 96, 96],
        rowHeights=30,
    )
    t.setStyle(TableStyle([("GRID", (0, 0), (-1, -1), 1, colors.black)]))
    t.wrapOn(c, 420, 200)
    t.drawOn(c, 65, 605)
    c.showPage()
    c.save()
    c = Canvas(str(folder / "blank.pdf"), invariant=1)
    c.rect(20, 80, 400, 500)
    c.save()
