"""Build a current, evidence-led report without changing the historical record.

Reads public repository metadata, explicit ledgers and allowlisted test receipts.
It never loads environment files, credential stores or commit message bodies.
"""
from pathlib import Path
import argparse
from collections import Counter
from datetime import date
import hashlib
import html
import json
import re
import subprocess

from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import BaseDocTemplate, Frame, Image, PageBreak, PageTemplate, Paragraph, Spacer, Table, TableStyle
from reportlab.platypus.tableofcontents import TableOfContents
from pypdf import PdfReader, PdfWriter

ROOT = Path(__file__).resolve().parent.parent
HISTORICAL_EXPECTED_SHA256 = "9063295fcde42c6d05a2b90d80504c98c3708e77b357fa5178e00739e68ae2d0"
SECRET_PATTERNS = [
    re.compile(r"\bsk-(?:(?:proj|svcacct|ant)-)?[A-Za-z0-9_-]{30,}\b"),
    re.compile(r"\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})\b"),
    re.compile(r"\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{24,}\b"),
    re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"),
    re.compile(r"\bAIza[A-Za-z0-9_-]{35}\b"),
    re.compile(r"\bxox[baprs]-[A-Za-z0-9-]{24,}\b"),
    re.compile(r"\b(?:AKIA|ASIA)[A-Z0-9]{16}\b"),
]
PRIVATE_PARTS = re.compile(r"(?:^|/)(?:\.git|node_modules|\.vercel|\.netlify|\.zorifi-private|\.ssh|\.aws|\.azure|credentials?|output|tmp|artifacts)(?:/|$)", re.I)
PRIVATE_NAMES = re.compile(r"(?:^|/)(?:\.env(?:\..*)?|[^/]*(?:service[-_]?account|credentials?|auth[-_]?token)[^/]*\.json|id_rsa|id_ed25519)$", re.I)
NAVY, PURPLE, INK, MUTED = [colors.HexColor(c) for c in ("#17152b", "#7047b4", "#27283b", "#62687b")]
PALE, CYAN = colors.HexColor("#f2eff9"), colors.HexColor("#39b6c5")


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT, text=True, encoding="utf-8", errors="replace", stderr=subprocess.DEVNULL)


def permitted(path):
    return not (PRIVATE_PARTS.search(path) or PRIVATE_NAMES.search(path))


def redact(value):
    text = "" if value is None else str(value)
    for pattern in SECRET_PATTERNS:
        text = pattern.sub("[credential omitted]", text)
    return text


def load_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def repo_inventory(checkpoint):
    files, tests = [], []
    for line in git("ls-tree", "-r", "-l", checkpoint).splitlines():
        left, path = line.split("\t", 1)
        if not permitted(path):
            continue
        _, kind, oid, size = left.split()
        if kind != "blob":
            continue
        files.append({"path": redact(path), "bytes": int(size), "blob": oid})
        if path.startswith("tests/") and re.search(r"\.[cm]?js$", path):
            source = git("show", checkpoint + ":" + path)
            titles = [redact(m.group(2)) for m in re.finditer(r"\btest\(\s*(['\"])([^'\"\n]+)\1", source)]
            tests.append({"path": redact(path), "titles": titles})
    history = []
    fields = git("log", "--all", "--reverse", "--topo-order", "--date=iso-strict", "--format=%H%x00%ad%x00%s%x00").split("\0")
    for i in range(0, len(fields) - 2, 3):
        oid = fields[i].strip()
        if not re.fullmatch(r"[a-f0-9]{40}", oid):
            continue
        changes = []
        for line in git("-c", "core.quotepath=false", "show", "--format=", "--name-status", oid).splitlines():
            parts = line.split("\t")
            visible = [redact(p) for p in parts[1:] if permitted(p)]
            if visible:
                changes.append(parts[0] + " " + " -> ".join(visible))
        history.append({"sha": oid, "date": fields[i + 1], "subject": redact(fields[i + 2]), "changes": changes})
    return files, tests, history


def completed_unit_receipts():
    result = []
    for path in sorted((ROOT / "artifacts").glob("continuation-*-tests.log")):
        text = path.read_text(encoding="utf-8-sig", errors="replace")
        values = {}
        for name in ("tests", "pass", "fail", "cancelled", "skipped", "todo"):
            hits = re.findall(r"^\s*[ℹ#]?\s*" + name + r"\s+(\d+)\s*$", text, re.M)
            if hits:
                values[name] = int(hits[-1])
        if all(k in values for k in ("tests", "pass", "fail", "skipped")) and "duration_ms" in text:
            result.append({"path": path.relative_to(ROOT).as_posix(), **values})
    return result


def build(report_date):
    report_date_obj = date.fromisoformat(report_date)
    date_label = report_date_obj.strftime("%d %B %Y").lstrip("0")
    out = ROOT / ("output/pdf/Zorifi-Implementation-Record-" + report_date + ".pdf")
    tmp = ROOT / "tmp/pdfs/implementation-update"
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp.mkdir(parents=True, exist_ok=True)
    historical = ROOT / "output/pdf/Zorifi-Complete-Implementation-Record.pdf"
    historical_hash = hashlib.sha256(historical.read_bytes()).hexdigest()
    if historical_hash != HISTORICAL_EXPECTED_SHA256:
        raise ValueError("The historical PDF differs from the preserved baseline; it was not overwritten by this builder.")
    status_path, requirements_path = ROOT / "docs/ultimate/STATUS.json", ROOT / "docs/ultimate/requirements.json"
    initial_hashes = {p.relative_to(ROOT).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest() for p in (status_path, requirements_path, historical, Path(__file__).resolve(), ROOT / "scripts/verify-implementation-update.py")}
    status = load_json(status_path)
    requirements = load_json(requirements_path)
    assert len(status["areas"]) == 40 and len(requirements["requirements"]) == 1673
    source_commit = git("rev-parse", "HEAD").strip()
    files, test_files, history = repo_inventory(source_commit)
    unit_receipts = completed_unit_receipts()
    latest = unit_receipts[-1] if unit_receipts else None
    branch = git("branch", "--show-current").strip()
    phase263_path = ROOT / "artifacts/continuation-263-release-receipt.json"
    release = load_json(phase263_path) if phase263_path.exists() else None
    previous_release_path = ROOT / "artifacts/continuation-262-release-receipt.json"
    previous_release = load_json(previous_release_path) if previous_release_path.exists() else None
    if previous_release_path.exists():
        initial_hashes[previous_release_path.relative_to(ROOT).as_posix()] = hashlib.sha256(previous_release_path.read_bytes()).hexdigest()
    continuations = sorted(
        (p for p in (ROOT / "docs/ultimate").glob("CONTINUATION*.txt") if p.name >= "CONTINUATION-2026-11-18"),
        key=lambda p: (p.name[13:23], int(re.search(r"PHASE(\d+)", p.name).group(1)) if re.search(r"PHASE(\d+)", p.name) else 0),
    )
    for path in continuations:
        initial_hashes[path.relative_to(ROOT).as_posix()] = hashlib.sha256(path.read_bytes()).hexdigest()
    if phase263_path.exists():
        initial_hashes[phase263_path.relative_to(ROOT).as_posix()] = hashlib.sha256(phase263_path.read_bytes()).hexdigest()
    for item in unit_receipts:
        path = ROOT / item["path"]
        initial_hashes[path.relative_to(ROOT).as_posix()] = hashlib.sha256(path.read_bytes()).hexdigest()

    for name, font in (("UpdateSegoe", "segoeui.ttf"), ("UpdateBold", "segoeuib.ttf")):
        pdfmetrics.registerFont(TTFont(name, str(Path("C:/Windows/Fonts") / font)))
    pdfmetrics.registerFontFamily("UpdateSegoe", normal="UpdateSegoe", bold="UpdateBold", italic="UpdateSegoe", boldItalic="UpdateBold")
    charmap = pdfmetrics.getFont("UpdateSegoe").face.charToGlyph
    replacements = set()

    def normal(value):
        text = redact(value).replace("\r", "")
        for char in ("‐", "‑", "‒", "–", "—", "−"):
            text = text.replace(char, "-")
        text = text.replace("\u00a0", " ")
        safe = []
        for char in text:
            if char in "\n\t" or ord(char) in charmap:
                safe.append(char)
            else:
                tag = "[U+%04X]" % ord(char)
                replacements.add(tag)
                safe.append(tag)
        return "".join(safe)

    def esc(value):
        return html.escape(normal(value))

    styles = getSampleStyleSheet()
    styles.add(ParagraphStyle(name="UBody", fontName="UpdateSegoe", fontSize=9, leading=13.4, textColor=INK, spaceAfter=7, splitLongWords=True))
    styles.add(ParagraphStyle(name="USmall", parent=styles["UBody"], fontSize=7.4, leading=10.8, spaceAfter=4))
    styles.add(ParagraphStyle(name="UTiny", parent=styles["UBody"], fontSize=6.7, leading=9.5, spaceAfter=3))
    styles.add(ParagraphStyle(name="UH1", fontName="UpdateBold", fontSize=21, leading=27, textColor=NAVY, spaceBefore=6, spaceAfter=14, keepWithNext=True))
    styles.add(ParagraphStyle(name="UH2", fontName="UpdateBold", fontSize=12, leading=16, textColor=PURPLE, spaceBefore=12, spaceAfter=7, keepWithNext=True))
    story = []

    def p(value, kind="UBody"):
        story.append(Paragraph(esc(value).replace("\n", "<br/>"), styles[kind]))

    def h1(value):
        story.extend([PageBreak(), Paragraph(esc(value), styles["UH1"])])

    def h2(value):
        story.append(Paragraph(esc(value), styles["UH2"]))

    def bullets(values, kind="UBody"):
        for value in values:
            story.append(Paragraph('<font color="#7047b4">&#8226;</font> ' + esc(value), styles[kind]))

    def table(headers, rows, widths):
        cells = [[Paragraph("<b>" + esc(v) + "</b>", styles["USmall"]) for v in headers]]
        cells.extend([[Paragraph(esc(v), styles["USmall"]) for v in row] for row in rows])
        item = Table(cells, colWidths=widths, repeatRows=1, hAlign="LEFT")
        item.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, 0), PALE), ("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 7), ("RIGHTPADDING", (0, 0), (-1, -1), 7), ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 5), ("LINEBELOW", (0, 0), (-1, 0), .7, PURPLE), ("LINEBELOW", (0, 1), (-1, -1), .25, colors.HexColor("#e1dfeb"))]))
        story.extend([item, Spacer(1, 8)])

    class Report(BaseDocTemplate):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, **kwargs)
            self.addPageTemplates(PageTemplate(id="body", frames=[Frame(47, 48, 501, 738, leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)], onPage=self.decorate))
            self.mark = 0
            self.section = ""

        def decorate(self, canvas, doc):
            if doc.page == 1:
                canvas.setFillColor(NAVY)
                canvas.rect(0, 0, 595.28, 841.89, fill=1, stroke=0)
                canvas.setStrokeColor(PURPLE)
                for x in (355, 390, 425):
                    canvas.circle(x, 657, 137, stroke=1, fill=0)
                canvas.setFillColor(CYAN)
                canvas.circle(485, 710, 5, fill=1, stroke=0)
                return
            canvas.saveState()
            canvas.setStrokeColor(colors.HexColor("#d8d6e3"))
            canvas.line(47, 808, 548, 808)
            canvas.line(47, 39, 548, 39)
            canvas.setFillColor(MUTED)
            canvas.setFont("UpdateSegoe", 7)
            canvas.drawString(47, 818, "ZORIFI / CURRENT IMPLEMENTATION RECORD")
            canvas.drawRightString(548, 818, date_label.upper())
            canvas.drawString(47, 25, "J.U.P.C.O Enterprises | Evidence and remaining scope")
            canvas.drawRightString(548, 25, str(doc.page))
            canvas.restoreState()

        def beforeDocument(self):
            self.mark = 0

        def afterFlowable(self, item):
            if isinstance(item, Paragraph) and item.style.name in ("UH1", "UH2"):
                text = item.getPlainText()
                level = 0 if item.style.name == "UH1" else 1
                key = "update-section-%d" % self.mark
                self.mark += 1
                self.canv.bookmarkPage(key)
                self.canv.addOutlineEntry(text, key, level=level, closed=level == 0)
                if level == 0:
                    self.notify("TOCEntry", (0, text, self.page, key))

    story.append(Spacer(1, 85))
    logo = ROOT / "icons/icon-512.png"
    if logo.exists():
        story.append(Image(str(logo), width=62, height=62, hAlign="LEFT"))
    story.append(Spacer(1, 29))
    story.append(Paragraph("ZORIFI", ParagraphStyle("UCoverBrand", fontName="UpdateBold", fontSize=19, leading=24, textColor=colors.HexColor("#bb9dff"))))
    story.append(Spacer(1, 14))
    story.append(Paragraph("The implementation<br/>record, updated", ParagraphStyle("UCoverTitle", fontName="UpdateBold", fontSize=34, leading=42, textColor=colors.white)))
    story.append(Spacer(1, 25))
    story.append(Paragraph("Current capabilities, verified development,<br/>the complete requirements index<br/>and unfinished work", ParagraphStyle("UCoverSub", fontName="UpdateSegoe", fontSize=14, leading=21, textColor=colors.HexColor("#cecade"))))
    story.append(Spacer(1, 42))
    story.append(Paragraph(esc("Prepared for Jayson Uche\nJ.U.P.C.O Enterprises\n" + date_label).replace("\n", "<br/>"), ParagraphStyle("UCoverOwner", fontName="UpdateSegoe", fontSize=11, leading=18, textColor=colors.HexColor("#e0ddec"))))
    story.append(Spacer(1, 30))
    story.append(Paragraph("40 master areas / 1,673 original requirement rows<br/>Overall status: PARTIAL", ParagraphStyle("UCoverStatus", fontName="UpdateSegoe", fontSize=10, leading=15, textColor=colors.HexColor("#bdb5d1"))))

    h1("Contents")
    toc = TableOfContents()
    toc.levelStyles = [ParagraphStyle("UTOC", fontName="UpdateBold", fontSize=9.2, leading=16, textColor=NAVY, spaceBefore=5)]
    story.append(toc)

    h1("1. Current findings and how to read this record")
    p("This report reconciles the recoverable repository, its reachable Git history, the current forty-area master ledger, all 1,673 original requirement rows, dated continuation reports and explicit verification receipts. It does not certify lost uncommitted work, inaccessible conversations, unrecorded cloud activity or every proposed feature.")
    p("Zorifi is an app made by J.U.P.C.O Enterprises. Its CEO is Jayson Uche. This is the owner-supplied product identity, not an independent company-registration search.")
    table(["Snapshot", "Recorded value"], [["Report date", date_label], ["Current branch", branch], ["Tracked source checkpoint", source_commit], ["Ledger updated", status.get("date")], ["Overall master status", status.get("overall")], ["Areas / original source rows", "40 / 1,673"], ["Latest ledger unit count", status.get("latestTests")], ["Newest completed full-suite receipt", (str(latest["pass"]) + "/" + str(latest["tests"]) + " passed; " + str(latest["fail"]) + " failed; " + latest["path"]) if latest else "No completed full-suite receipt found"], ["Tracked files / reachable commits", str(len(files)) + " / " + str(len(history))]], [158, 343])
    p("The current sections are authoritative for the latest ledger snapshot. The 17 November PDF is preserved as a clearly dated historical appendix, including its original page numbers. Its then-current MP4 failure is historical: later continuation reports document the repaired real MP4 path and decoded output tests. Those later successes remain bounded scenarios, not every-codec/every-device certification.")
    p("Current implementation evidence describes this development branch. It does not imply those changes have been promoted to the unchanged public 3.47.0 Beta baseline. The specific deployment and protected-hosting receipts state what was actually observed.")
    bullets(["A source implementation is not proof of live provider access, deployment, production entitlement enforcement or universal artistic quality.", "Unit tests, authenticated local transport fixtures, emulator checks, real local media exports and signed-in hosted acceptance are different evidence types.", "An overall Partial area may contain useful verified features and also major unfinished capabilities. The complete row index keeps individual acceptance gaps visible.", "Private environment and credential stores, dependencies, generated artifacts and commit message bodies are excluded from inventory collection. Unsupported font glyphs are printed as explicit Unicode code-point tags; ASCII hyphens are used for typographic dashes."])

    h2("Production, preview and spending boundaries")
    p("Public production remains the recorded 3.47.0 Beta baseline at https://zorifi.vercel.app/ (source aa2f9e77a2f92cf8298a3b77e05c40b84c53bbcb), subject to the explicit observed receipts below. Development improvements use the protected preview; a hosting success or unauthenticated redirect is not full signed-in hosted UI/provider acceptance.")
    p("No new paid services, live prices, charges or Firebase upgrade are enabled by this report. Firebase stays on Spark and the working initial AI ceiling remains GBP15 per month. Previously exposed-key revocation is externally unverified. Studio project media remains device-local; original projects are not silently moved to Firebase.")
    p("Phase 263 protected release receipt: " + ("recorded" if release else "PENDING / not yet present at build time") + ".")
    for label, receipt in (("Latest phase 263 receipt", release), ("Previous phase 262 receipt", previous_release)):
        if not receipt:
            continue
        h2(label)
        rows = [["Observed at", receipt.get("checkedAt", "Not recorded")], ["Runtime commit", receipt.get("runtimeCommit", "Not recorded")], ["Documentation commit", receipt.get("documentationCommit", "Not recorded")]]
        for name in ("runtime", "documentation"):
            item = receipt.get("vercel", {}).get(name, {})
            rows.append([name.capitalize() + " hosting CI state", item.get("state", "Not recorded")])
            rows.append([name.capitalize() + " hosting CI receipt", item.get("url", "Not recorded")])
        for name in ("public", "protected"):
            item = receipt.get(name, {})
            rows.append([name.capitalize() + " metadata status", item.get("status", "Not recorded")])
            if item.get("release"):
                rows.append([name.capitalize() + " recorded release", json.dumps(item["release"], ensure_ascii=False)])
        rows.extend([["Full signed-in hosted acceptance", receipt.get("fullHostedSignedInAcceptance", "Not recorded")], ["Production promoted", receipt.get("productionPromoted", "Not recorded")], ["Paid services enabled", receipt.get("paidServicesEnabled", "Not recorded")]])
        table(["Boundary", "Evidence"], rows, [158, 343])

    h1("2. All forty master areas: capabilities, evidence and gaps")
    p("The following is the complete current area ledger. Its recorded evidence and remaining-scope paragraphs are reproduced together because the source ledger intentionally keeps both implemented behavior and unfinished acceptance. Source paths and test pointers enable review without treating a claim as certification.")
    table(["Part", "Area", "Status"], [[a["part"], a["title"], a["status"]] for a in status["areas"]], [35, 382, 84])
    for area in status["areas"]:
        h2("PART %d - %s [%s]" % (area["part"], area["title"], area["status"]))
        p("Implementation: " + ", ".join(area.get("code", [])), "USmall")
        p("Evidence pointers: " + (", ".join(area.get("tests", [])) or "No dedicated acceptance recorded"), "USmall")
        bullets(area.get("remaining", []))
    h2("Open release gates")
    bullets(status.get("blockers", []))

    h1("3. Dated continuation reports since 18 November")
    p("These are dated implementation records, not a combined claim that every capability is now complete. Later reports supersede earlier limitations only where they provide specific implementation and verification evidence. Pending language remains pending until an observed receipt resolves it.")
    for path in continuations:
        h2(path.name)
        p("Source: docs/ultimate/" + path.name + " | SHA-256 " + hashlib.sha256(path.read_bytes()).hexdigest(), "UTiny")
        text = path.read_text(encoding="utf-8-sig", errors="replace")
        for block in re.split(r"\n\s*\n", text.strip()):
            p(block, "USmall")

    h1("4. Verification inventory and latest receipts")
    p("Completed full-unit logs are listed without inventing missing runs. Test titles below are a source inventory, not a sum of current successful executions. Browser/voice hardware and paid-provider acceptance are separate from the unit count.")
    table(["Full-suite receipt", "Passed / total", "Failed / skipped"], [[x["path"], str(x["pass"]) + " / " + str(x["tests"]), str(x["fail"]) + " / " + str(x["skipped"])] for x in unit_receipts], [319, 91, 91])
    for name in ("native-filter-lfo-browser.json", "native-filter-lfo-performance.json", "native-dash-trim-browser.json", "motion-dash-trim-browser.json", "continuation-263-regression-results.json"):
        path = ROOT / "artifacts" / name
        if not path.exists():
            continue
        initial_hashes[path.relative_to(ROOT).as_posix()] = hashlib.sha256(path.read_bytes()).hexdigest()
        data = load_json(path)
        h2("Recorded receipt: " + name)
        p("A local artifact is not automatically a live-provider or hosted acceptance certificate. Full receipt remains at artifacts/" + name, "USmall")
        if isinstance(data, dict):
            for key, value in data.items():
                if key in ("midi", "notes", "samples", "actualPCM", "independentPCM", "bounds", "layouts", "sourceMetadata", "sources", "workers"):
                    if isinstance(value, (list, dict)):
                        p(key + ": " + str(len(value)) + " structured entries (see source receipt)", "USmall")
                        continue
                encoded = json.dumps(value, ensure_ascii=False, separators=(",", ":"))
                if "base64" in encoded or encoded.startswith('"data:'):
                    continue
                if len(encoded) > 2300:
                    p(key + ": structured receipt data retained in the source artifact (" + str(len(encoded)) + " characters)", "USmall")
                else:
                    p(key + ": " + encoded, "USmall")
    h2("Current tracked test-file and case-title inventory")
    for item in test_files:
        p(item["path"], "USmall")
        if item["titles"]:
            bullets(item["titles"], "UTiny")
        else:
            p("Browser/workflow harness or helper; no static node:test title extracted.", "UTiny")

    h1("5. Complete original requirements index: 1,673 rows")
    p("Every original ledger row is included with its identifier, current status, source line and original requirement text. Headings and examples are retained as rows; Unverified means individual acceptance is not certified, not necessarily that no related code exists. Detailed area evidence is in section 2 and dated changes in section 3.")
    counts = Counter(x["status"] for x in requirements["requirements"])
    table(["Status", "Rows"], [[k, v] for k, v in sorted(counts.items())], [370, 131])
    for item in requirements["sources"]:
        h2("Source " + item["id"])
        p("Original source SHA-256 " + item["sha256"] + " | " + str(item["lines"]) + " lines | reviewed=" + str(item.get("reviewed")), "USmall")
        for row in (x for x in requirements["requirements"] if x["source"] == item["id"]):
            story.append(Paragraph("<b>" + esc(row["id"]) + "</b>  [" + esc(row["status"]) + "]  <font color=\"#62687b\">source line " + str(row["line"]) + "</font><br/>" + esc(row["text"]), styles["USmall"]))
            story.append(Spacer(1, 3))

    h1("6. Recoverable development chronology")
    p("This is all reachable Git history across available refs in topological order, with commit subjects and public changed-path metadata. Commit presence does not mean production deployment. Private paths and commit bodies are excluded. Lost uncommitted work and inaccessible external records cannot be reconstructed from this ledger.")
    for commit in history:
        h2(commit["date"][:10] + " - " + commit["subject"])
        p(commit["sha"] + " | " + commit["date"], "USmall")
        p("; ".join(commit["changes"]) or "No eligible public changed paths", "UTiny")

    h1("7. Current tracked file ledger")
    p("Every eligible file tracked at the source checkpoint is listed with byte size and its immutable Git blob identifier. These are repository metadata, not reads of private credential files. Uncommitted additions are not in this checkpoint inventory; rerun after the final source commit to include them. The owner's existing README change is not attributed to this implementation phase.")
    for item in files:
        p(item["path"] + " | " + str(item["bytes"]) + " bytes | blob " + item["blob"], "UTiny")

    h1("8. Preserved historical appendix: 17 November 2026")
    p("The following 131-page document is the original historical implementation record, preserved as a dated appendix. Its printed page numbering restarts at 1. Its historical limitations, test totals and deployment statements are not silently restated as current results. The current sections and later dated continuations take precedence for subsequent verified changes.")
    p("In particular, the historical report's 17 November MP4 limitation was followed by later repairs and real decoded MP4 tests documented in the continuation reports. Neither the older failure nor the later bounded successes certify every device, codec, export range or resolution.")
    p("Original PDF SHA-256: " + historical_hash, "USmall")
    p("Original PDF bytes: " + str(historical.stat().st_size), "USmall")

    front = tmp / "current-sections.pdf"
    doc = Report(str(front), pagesize=(595.28, 841.89), title="Zorifi Implementation Record - " + report_date, author="J.U.P.C.O Enterprises")
    doc.multiBuild(story)
    reader = PdfReader(front)
    history_reader = PdfReader(historical)
    writer = PdfWriter()
    writer.append(reader, import_outline=True)
    current_pages = len(reader.pages)
    writer.append(history_reader, import_outline=False)
    writer.add_outline_item("Historical 17 November 2026 record (original page 1)", current_pages)
    writer.add_metadata({"/Title": "Zorifi Implementation Record - " + date_label, "/Author": "J.U.P.C.O Enterprises", "/Subject": "Current evidence, 40 areas, 1673 original requirements and preserved historical record"})
    with out.open("wb") as stream:
        writer.write(stream)
    assert hashlib.sha256(historical.read_bytes()).hexdigest() == historical_hash
    inputs = [ROOT / "docs/ultimate/STATUS.json", ROOT / "docs/ultimate/requirements.json", *continuations]
    if phase263_path.exists():
        inputs.append(phase263_path)
    if latest:
        inputs.append(ROOT / latest["path"])
    for path, expected in initial_hashes.items():
        if hashlib.sha256((ROOT / path).read_bytes()).hexdigest() != expected:
            raise ValueError("A report input changed while building; rebuild after editing is complete: " + path)
    if git("rev-parse", "HEAD").strip() != source_commit:
        raise ValueError("The tracked source checkpoint advanced while building; rebuild the report.")
    receipt = {"schema": "zorifi.implementation-pdf-build/2", "reportDate": report_date, "output": str(out), "sourceCommit": source_commit, "branch": branch, "ledgerDate": status.get("date"), "overall": status.get("overall"), "ledgerTests": status.get("latestTests"), "latestCompletedUnitReceipt": latest, "phase263ReleaseReceiptPresent": bool(release), "currentPages": current_pages, "historicalPages": len(history_reader.pages), "pages": current_pages + len(history_reader.pages), "bytes": out.stat().st_size, "sha256": hashlib.sha256(out.read_bytes()).hexdigest(), "historicalSha256": historical_hash, "areas": len(status["areas"]), "requirements": len(requirements["requirements"]), "continuationReports": [p.name for p in continuations], "trackedFiles": len(files), "testFiles": len(test_files), "reachableCommits": len(history), "unicodeCodepointTags": sorted(replacements), "inputHashes": initial_hashes}
    (ROOT / "artifacts").mkdir(exist_ok=True)
    (ROOT / "artifacts/implementation-update-pdf-build.json").write_text(json.dumps(receipt, indent=2), encoding="utf-8")
    print(json.dumps(receipt))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--date", default="2026-11-30", help="Client/report date, YYYY-MM-DD")
    args = parser.parse_args()
    build(args.date)
