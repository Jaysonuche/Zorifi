"""Verify the current PDF's coverage, boundaries, secrets and rendered pages."""
from pathlib import Path
import argparse
import hashlib
import json
import re
import subprocess

import pdfplumber
from pypdf import PdfReader
from PIL import Image, ImageOps, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
HISTORICAL_SHA256 = "9063295fcde42c6d05a2b90d80504c98c3708e77b357fa5178e00739e68ae2d0"
TOKEN_PATTERNS = [
    ("private-key", re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----")),
    ("provider-key", re.compile(r"\bsk-(?:(?:proj|svcacct|ant)-)?[A-Za-z0-9_-]{30,}\b")),
    ("github-token", re.compile(r"\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})\b")),
    ("payment-secret", re.compile(r"\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{24,}\b")),
    ("google-key", re.compile(r"\bAIza[A-Za-z0-9_-]{35}\b")),
    ("slack-token", re.compile(r"\bxox[baprs]-[A-Za-z0-9-]{24,}\b")),
    ("aws-id", re.compile(r"\b(?:AKIA|ASIA)[A-Z0-9]{16}\b")),
]


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def load(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def compact(value):
    value = str(value)
    for char in ("‐", "‑", "‒", "–", "—", "−"):
        value = value.replace(char, "-")
    for _, pattern in TOKEN_PATTERNS:
        value = pattern.sub("[credential omitted]", value)
    return re.sub(r"\s+", "", value)


def verify(report_date, render=True, require_release=False):
    source = ROOT / ("output/pdf/Zorifi-Implementation-Record-" + report_date + ".pdf")
    build = load(ROOT / "artifacts/implementation-update-pdf-build.json")
    status = load(ROOT / "docs/ultimate/STATUS.json")
    raw = load(ROOT / "docs/ultimate/requirements.json")
    historical = ROOT / "output/pdf/Zorifi-Complete-Implementation-Record.pdf"
    out = ROOT / "tmp/pdfs/implementation-update-review"
    out.mkdir(parents=True, exist_ok=True)
    errors, warnings, outside, margin, short, all_text, current_text, current_body = [], [], [], [], [], [], [], []
    if sha(source) != build["sha256"]:
        errors.append("The PDF bytes differ from the build receipt.")
    if sha(historical) != HISTORICAL_SHA256 or build["historicalSha256"] != HISTORICAL_SHA256:
        errors.append("Historical source PDF changed.")
    for path, expected in build.get("inputHashes", {}).items():
        if sha(ROOT / path) != expected:
            errors.append("Input changed after PDF build: " + path)
    head = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    if head != build["sourceCommit"]:
        errors.append("Source checkpoint advanced after PDF build; rebuild the final record.")
    if build["ledgerTests"] != status.get("latestTests"):
        errors.append("Latest ledger test count changed after PDF build.")
    if len(status["areas"]) != 40 or len(raw["requirements"]) != 1673:
        errors.append("Master area/row inventory is incomplete.")
    if require_release and not build.get("phase263ReleaseReceiptPresent"):
        errors.append("Final phase263 release receipt is not present; this remains a draft.")
    if require_release and not (ROOT / "docs/ultimate/CONTINUATION-2026-11-30-PHASE263.txt").exists():
        errors.append("Final phase263 continuation report is missing.")
    if not build.get("phase263ReleaseReceiptPresent"):
        warnings.append("Phase263 hosting receipt pending; draft labels are intentional.")

    reader, old_reader = PdfReader(source), PdfReader(historical)
    if len(reader.pages) != build["pages"]:
        errors.append("Page count differs from the build receipt.")
    if len(old_reader.pages) != 131 or build["historicalPages"] != 131:
        errors.append("Preserved historical appendix does not contain 131 pages.")
    original_streams_match = True
    for index, old_page in enumerate(old_reader.pages):
        copied = reader.pages[build["currentPages"] + index]
        if old_page.get_contents().get_data() != copied.get_contents().get_data() or list(old_page.mediabox) != list(copied.mediabox):
            original_streams_match = False
            break
    if not original_streams_match:
        errors.append("Historical appendix page streams differ from the original.")

    contacts, contact = [], None
    critical_markers = ["1. Current findings", "2. All forty", "PART 14 -", "PART 25 -", "CONTINUATION-2026-11-30-PHASE263.txt", "4. Verification inventory", "5. Complete original requirements", "6. Recoverable development chronology", "7. Current tracked file", "8. Preserved historical appendix"]
    critical = {"Cover": 1, "Historical original cover": build["currentPages"] + 1, "Last page": build["pages"]}
    with pdfplumber.open(source) as pdf:
        for index, page in enumerate(pdf.pages):
            number = index + 1
            text = page.extract_text() or ""
            all_text.append(text)
            if index < build["currentPages"]:
                current_text.append(text)
                current_body.append(page.within_bbox((45, 45, 550, page.height - 45)).extract_text() or "")
            if len(text) < 110:
                short.append(number)
            chars = page.chars
            count = sum(1 for c in chars if c["x0"] < -.5 or c["x1"] > page.width + .5 or c["top"] < -.5 or c["bottom"] > page.height + .5)
            if count:
                outside.append({"page": number, "characters": count})
            if 1 < number <= build["currentPages"]:
                body = [c for c in chars if 45 <= c["top"] <= page.height - 45]
                count = sum(1 for c in body if c["x0"] < 45 or c["x1"] > 550)
                if count:
                    margin.append({"page": number, "characters": count})
            if "Contents" not in text[:150]:
                for marker in critical_markers:
                    if marker in text and marker not in critical:
                        critical[marker] = number
            if render:
                image = page.to_image(resolution=84).original.convert("RGB")
                image.save(out / ("page-%03d.png" % number))
                if index % 20 == 0:
                    contact = Image.new("RGB", (1120, 1580), "#dfe3eb")
                    draw = ImageDraw.Draw(contact)
                thumb = ImageOps.contain(image, (260, 285))
                x, y = 15 + (index % 4) * 278, 28 + ((index % 20) // 4) * 310
                contact.paste(thumb, (x, y))
                draw.text((x, y - 17), "Page " + str(number), fill="#25283a")
                thumb.close()
                image.close()
                if index % 20 == 19 or number == len(pdf.pages):
                    name = "contact-%03d.png" % (index // 20 * 20 + 1)
                    contact.save(out / name)
                    contact.close()
                    contacts.append(name)
            page.close()
        if render:
            for label, number in critical.items():
                image = pdf.pages[number - 1].to_image(resolution=125).original.convert("RGB")
                safe = re.sub(r"[^A-Za-z0-9]+", "-", label).strip("-")[:70]
                image.save(out / ("critical-%03d-%s.png" % (number, safe)))
                image.close()
                pdf.pages[number - 1].close()
    joined = "\n".join(all_text)
    current = "\n".join(current_text)
    compact_body = compact("\n".join(current_body))
    missing_ids, wrong_status = [], []
    for row in raw["requirements"]:
        if row["id"] not in current:
            missing_ids.append(row["id"])
        elif not re.search(re.escape(row["id"]) + r"\s+\[" + re.escape(row["status"]) + r"\]", current):
            wrong_status.append(row["id"])
    missing_areas = [a["part"] for a in status["areas"] if not re.search(r"PART\s+" + str(a["part"]) + r"\s*-", current)]
    missing_requirement_text = [row["id"] for row in raw["requirements"] if compact(row["text"]) not in compact_body]
    missing_source_hashes = [item["id"] for item in raw["sources"] if item["sha256"] not in compact_body]
    missing_reports = [name for name in build["continuationReports"] if name not in current]
    token_findings = [{"category": name, "count": len(pattern.findall(joined))} for name, pattern in TOKEN_PATTERNS if pattern.search(joined)]
    bad_glyphs = {"replacementCharacters": joined.count("\ufffd"), "nullCharacters": joined.count("\x00")}
    required = ["J.U.P.C.O Enterprises", "Jayson Uche", "Overall status: PARTIAL", "Current capabilities", "1,673 original", "Historical", "MP4", "GBP15", "not full signed-in hosted"]
    missing_sections = [phrase for phrase in required if phrase.lower() not in joined.lower()]
    if outside:
        errors.append("Out-of-page text characters found.")
    if margin:
        errors.append("Current-section body text exceeds its intended horizontal margins.")
    if missing_ids or wrong_status or missing_areas or missing_reports or missing_sections or missing_requirement_text or missing_source_hashes:
        errors.append("Expected coverage or current statuses are missing from extracted text.")
    if token_findings:
        errors.append("Credential-shaped content detected; values were suppressed.")
    if any(bad_glyphs.values()):
        errors.append("Replacement/null text glyphs detected.")
    receipt = {"schema": "zorifi.implementation-pdf-verification/2", "reportDate": report_date, "source": str(source), "sha256": sha(source), "pages": len(reader.pages), "currentPages": build["currentPages"], "historicalPages": 131, "historicalSourceUnchanged": sha(historical) == HISTORICAL_SHA256, "historicalPageStreamsUnchanged": original_streams_match, "renderedEveryPage": render, "renderDirectory": str(out), "contactSheets": contacts, "criticalPages": critical, "outOfPageIssues": outside, "bodyMarginIssues": margin, "shortPagesForVisualReview": short, "missingRequirementIds": missing_ids, "wrongRequirementStatuses": wrong_status, "missingRequirementTexts": missing_requirement_text, "missingSourceHashes": missing_source_hashes, "missingAreaNumbers": missing_areas, "missingContinuationReports": missing_reports, "missingSections": missing_sections, "credentialShapeFindings": token_findings, "glyphChecks": bad_glyphs, "warnings": warnings, "errors": errors}
    (ROOT / "artifacts/implementation-update-pdf-check.json").write_text(json.dumps(receipt, indent=2), encoding="utf-8")
    print(json.dumps(receipt))
    if errors:
        raise SystemExit(1)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--date", default="2026-11-30")
    parser.add_argument("--no-render", action="store_true", help="Structural draft checks only; not final visual verification")
    parser.add_argument("--require-release", action="store_true", help="Refuse final acceptance without the phase263 release receipt")
    args = parser.parse_args()
    verify(args.date, render=not args.no_render, require_release=args.require_release)
