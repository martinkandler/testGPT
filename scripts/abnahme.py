"""Browser acceptance checks against dist/ at / and /sbau-akte/.

Requirements: Python Playwright, a Chromium binary, and pdftotext.
Use CHROMIUM_EXECUTABLE for a custom Chromium binary.
"""
import json
import os
import subprocess
import tempfile
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from zipfile import ZipFile

from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
fixtures = root / 'public/demo'
requests = set()
errors = []


class PagesHandler(SimpleHTTPRequestHandler):
    def log_message(self, _format, *args):
        pass

    def do_GET(self):
        requests.add(self.path)
        if self.path.startswith('/sbau-akte/'):
            self.path = self.path[len('/sbau-akte'):]
        super().do_GET()


def button(scope, name):
    return scope.get_by_role('button', name=name, exact=True)


def dialog(page, name):
    return page.get_by_role('dialog', name=name, exact=True)


def field(scope, name):
    return scope.get_by_label(name, exact=True)


def select(scope, name, value):
    scope.get_by_role('combobox', name=name, exact=True).select_option(value)


def nav(page, name):
    button(page.locator('.sidebar'), name).click()


def open_multi(scope, name):
    summary = scope.locator('summary').filter(has_text=name)
    if not summary.locator('..').evaluate('(element) => element.open'):
        summary.click()


def import_lv(page, filename):
    field(page, 'LV importieren / ersetzen').set_input_files(fixtures / filename)
    return dialog(page, 'LV-Importvorschau')


def pdf_text(file):
    return subprocess.check_output(['pdftotext', str(file), '-'], text=True)


def download(scope, page, label, directory):
    with page.expect_download() as result:
        button(scope, label).click()
    item = result.value
    path = directory / item.suggested_filename
    item.save_as(path)
    return path


def mutate_sample(page):
    page.evaluate("""() => new Promise((resolve, reject) => {
        const request = indexedDB.open('sbau-akte-independent');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
            const db = request.result;
            const tx = db.transaction('entries', 'readwrite');
            const store = tx.objectStore('entries');
            const entry = store.get('demo-entry-0');
            entry.onsuccess = () => store.put({ ...entry.result, quantity: '', plans: [...entry.result.plans, 'fehlt-in-abnahme'] });
            tx.oncomplete = () => { db.close(); resolve(); };
            tx.onerror = () => { db.close(); reject(tx.error); };
        };
    })""")


def draw(page, locator, strokes):
    locator.scroll_into_view_if_needed()
    box = locator.bounding_box()
    for x, y, ex, ey in strokes:
        page.mouse.move(box['x'] + box['width'] * x, box['y'] + box['height'] * y)
        page.mouse.down()
        page.mouse.move(box['x'] + box['width'] * ex, box['y'] + box['height'] * ey, steps=4)
        page.mouse.up()


def execute(browser, base, directory):
    def context(**size):
        return browser.new_context(**size)

    def visit(ctx, path='/sbau-akte/'):
        page = ctx.new_page()
        page.set_default_timeout(10000)
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(base + path)
        return page

    workspace = context(viewport={'width': 1360, 'height': 1000})
    page = visit(workspace, '/')
    expect(page.get_by_role('heading', name='Meine Bauvorhaben')).to_be_visible()
    page.goto(base + '/sbau-akte/')
    expect(page.get_by_text('Version 0.40.8').first).to_be_visible()
    deployed_release = page.request.get(base + '/sbau-akte/release.json')
    assert deployed_release.ok and deployed_release.json()['version'] == '0.40.8'
    expect(page.locator('.company-logo')).to_have_js_property('complete', True)
    assert page.locator('.company-logo').evaluate('(image) => image.naturalWidth') > 0

    # 2. Project, building, parts, multiple plan links and original revisions.
    button(page, 'Neues Bauvorhaben').click()
    editor = dialog(page, 'Neues Bauvorhaben')
    field(editor, 'Bezeichnung').fill('Separates Abnahmeprojekt')
    field(editor, 'Kostenstelle').fill('AB-02')
    button(editor, 'Bauvorhaben speichern').click()
    expect(page.get_by_role('heading', name='Separates Abnahmeprojekt')).to_be_visible()
    button(page, 'sbau.akte Startseite').click()
    button(page, 'Bauvorhaben öffnen').click()
    nav(page, 'Bauwerke')
    for title in ['Testwiderlager A', 'Testwiderlager B']:
        button(page, 'Bauwerk anlegen').click()
        item = dialog(page, 'Bauwerk anlegen')
        field(item, 'Bezeichnung').fill(title)
        field(item, 'Kurzbezeichnung').fill(title[-1])
        button(item, 'Speichern').click()
        expect(page.get_by_role('heading', name=title)).to_be_visible()
    nav(page, 'Bauteile')
    for title in ['Türmessung A', 'Türmessung B']:
        button(page, 'Bauteil anlegen').click()
        item = dialog(page, 'Bauteil anlegen')
        field(item, 'Bezeichnung').fill(title)
        button(item, 'Speichern').click()
        expect(page.get_by_text(title, exact=True)).to_be_visible()
    nav(page, 'Planverwaltung')
    button(page, 'Plan importieren').click()
    plan = dialog(page, 'Plan importieren')
    field(plan, 'Planbezeichnung').fill('Abnahmeplan')
    field(plan, 'Plannummer').fill('TP-1')
    field(plan, 'Originaldatei auswählen').set_input_files(fixtures / 'plan-01.pdf')
    open_multi(plan, 'Bauwerke zuordnen')
    for name in ['Testwiderlager A', 'Testwiderlager B']:
        plan.get_by_role('checkbox', name=name).check()
    open_multi(plan, 'Bauteile zuordnen')
    for name in ['Türmessung A', 'Türmessung B']:
        plan.get_by_role('checkbox', name=name).check()
    button(plan, 'Plan speichern').click()
    expect(page.get_by_text('2 Bauwerke · 2 Bauteile', exact=True)).to_be_visible()
    button(page, 'Plan bearbeiten').click()
    plan = dialog(page, 'Plan bearbeiten')
    field(plan, 'Plan ersetzen / Revision hinzufügen').set_input_files(fixtures / 'plan-01-vorabzug.pdf')
    field(plan, 'Neue Revision').fill('V1')
    button(plan, 'Plan speichern').click()
    expect(page.get_by_text('Revision V1', exact=False)).to_be_visible()
    button(page, 'Plan bearbeiten').click()
    plan = dialog(page, 'Plan bearbeiten')
    plan.get_by_role('combobox', name='Aktive Revision').select_option(index=0)
    button(plan, 'Plan speichern').click()
    expect(page.get_by_text('Revision 00', exact=False)).to_be_visible()
    print('02 Projekt, Bauwerke, Bauteile, Mehrfachzuordnung und Revision bestanden')

    button(page, 'sbau.akte Startseite').click()
    button(page, 'Musterprojekt öffnen').click()
    expect(page.get_by_role('heading', name='EÜ Lindenstraße – Neustadt')).to_be_visible()
    expect(page.locator('.dash-hero img')).to_have_js_property('complete', True)
    assert page.locator('.dash-hero img').evaluate('(image) => image.naturalWidth') > 0
    expect(button(page, 'Übungen starten')).to_be_visible()
    button(page, 'Übungen starten').click()
    button(page, 'Nächste Übung').click()
    button(page, 'Einklappen').click()
    expect(button(page, 'Übungen fortsetzen')).to_be_visible()
    button(page, 'Planviewer öffnen').click()
    button(page, 'Nächste Seite').click()
    expect(page.get_by_text('Seite 2 / 2', exact=True)).to_be_visible()
    pin = page.locator('button[data-marker="demo-marker-4"]')
    expect(pin).to_be_visible()
    rendered = page.get_by_label('Gerenderte Planseite')
    expect(rendered).to_have_attribute('data-rendered-page', '2')
    assert page.locator('.viewer a').get_attribute('href').endswith('#page=2')
    board = page.locator('.plan-board')
    pos = pin.bounding_box()
    center_x, center_y = pos['x'] + pos['width'] / 2, pos['y'] + pos['height'] / 2
    for _ in range(7):
        page.mouse.move(center_x, center_y)
        page.mouse.wheel(0, -111)
        page.wait_for_timeout(35)
    before = pin.bounding_box()
    assert abs(before['x'] - pos['x']) < 4
    page.mouse.move(center_x, center_y)
    page.mouse.down()
    page.mouse.move(center_x + 62, center_y + 36, steps=5)
    page.mouse.up()
    after = pin.bounding_box()
    assert abs(after['x'] - before['x'] - 62) < 10
    assert abs(after['y'] - before['y'] - 36) < 10
    zoom = page.locator('.viewer .tools').first.inner_text()
    pin.click()
    expect(page.get_by_role('heading', name='F01 – Fundament West')).to_be_visible()
    button(page.locator('.topbar'), 'Zurück').click()
    expect(page.get_by_text('Seite 2 / 2', exact=True)).to_be_visible()
    expect(pin).to_be_visible()
    restored = pin.bounding_box()
    assert abs(restored['x'] - after['x']) < 3 and abs(restored['y'] - after['y']) < 3
    assert page.locator('.viewer .tools').first.inner_text() == zoom
    select(page, 'Plan', 'demo-plan-raster')
    expect(page.locator('button[data-marker="demo-marker-6"]')).to_be_visible()
    expect(rendered).to_be_visible()
    expect(board).to_be_visible()
    assert any(path.startswith('/sbau-akte/assets/pdf.worker') for path in requests)
    assert '/sbau-akte/sbau-logo.svg' in requests and '/sbau-akte/icon.svg' in requests
    assert '/sbau-akte/demo/plan-01.pdf' in requests and '/sbau-akte/demo/foto-06.jpg' in requests
    print('01 Root und Unterpfad, Version, Logos, PDF-Worker und Demo-Medien bestanden')
    print('03 PDF-Seite 2, Radzoom, Pan über Marker, F01, exakter Rücksprung und Rasterplan bestanden')

    # 4. Add three drawing primitives to a single change.
    select(page, 'Plan', 'demo-plan-0')
    button(page, 'Bestandsplanung öffnen').click()
    button(page, 'Einpassen').click()
    expect(page.get_by_text('Seite 2 / 2', exact=True)).to_be_visible()
    button(page, 'Neue Bestandsänderung').click()
    change = dialog(page, 'Angaben zur Bestandsänderung')
    field(change, 'Änderungsnummer').fill('TEST-123')
    field(change, 'Bezeichnung').fill('Abnahmeskizze')
    select(change, 'Bauteil', 'demo-part-0')
    button(change, 'Zum Zeichnen').click()
    svg = page.locator('.plan-overlay svg.drawing-surface:not(.passive)')
    for tool, coords in [('Linie', (0.25, 0.24, 0.37, 0.33)), ('Rechteck', (0.35, 0.23, 0.45, 0.36)), ('Pfeil', (0.54, 0.33, 0.60, 0.28))]:
        button(page, tool).click()
        draw(page, svg, [coords])
    expect(svg.locator('[data-shape]')).to_have_count(3)
    button(page, 'Änderung speichern').click()
    change_row = page.locator('.list-row').filter(has_text='TEST-123')
    expect(change_row.get_by_text('3 Elemente', exact=False)).to_be_visible()
    nav(page, 'Bauteile')
    page.locator('.list-row').filter(has_text='F01 – Fundament West').get_by_role('button', name='Bauteilakte öffnen').click()
    expect(page.get_by_text('TEST-123 · Abnahmeskizze', exact=True)).to_have_count(1)
    page.locator('.list-row').filter(has_text='TEST-123').get_by_role('button', name='Ansehen').click()
    button(change_row, 'Ausblenden').click()
    expect(button(change_row, 'Einblenden')).to_be_visible()
    button(page, 'Exportieren').click()
    export = dialog(page, 'Bestandsplan exportieren')
    assert download(export, page, 'PDF', directory).read_bytes().startswith(b'%PDF')
    payload = json.loads(download(export, page, 'JSON', directory).read_text())
    assert len(payload) == 1 and payload[0]['no'] == 'BÄ-001'
    button(export, 'Schließen').click()
    print('04 Bestandsänderung mit drei Elementen, Bauteilakte, Sichtbarkeit und PDF/JSON bestanden')

    # 5. Photos, cover contents and PDF preview with a second association.
    nav(page, 'Fotodokumentation')
    select(page, 'Bauwerk', 'demo-building-0')
    select(page, 'Bauteil', 'demo-part-0')
    expect(page.locator('.photo-card')).to_have_count(3)
    card = page.locator('.photo-card').filter(has_text='Betonage Fundament West').first
    button(card, 'Foto öffnen').click()
    photo = dialog(page, 'Betonage Fundament West')
    button(photo, 'Annotieren').click()
    button(photo, 'Pfeil').click()
    draw(page, photo.locator('.drawing-surface'), [(0.23, 0.3, 0.52, 0.53)])
    expect(photo.locator('[data-shape]')).to_have_count(1)
    button(photo, 'Foto speichern').click()
    select(page, 'Annotation', 'Mit Annotation')
    expect(page.locator('.photo-card')).to_have_count(1)
    button(page, 'Fotobericht erstellen').click()
    title = dialog(page, 'Titel des Fotoberichts')
    field(title, 'Eingabe').fill('F01 Fotobericht Abnahme')
    report = download(title, page, 'OK', directory)
    cover = pdf_text(report).split('\f')[0]
    assert 'F01 Fotobericht Abnahme' in cover and 'Widerlager West' in cover and 'Fundament West' in cover
    nav(page, 'Qualitätsnachweise')
    row = page.locator('.list-row').filter(has_text='Muster Feldaufmaß Nr. 1')
    button(row, 'Vorschau / Bearbeiten').click()
    doc = dialog(page, 'Muster Feldaufmaß Nr. 1 · F01')
    expect(doc.get_by_label('Gerenderter Qualitätsnachweis')).to_be_visible()
    open_multi(doc, 'Bauteile zuordnen')
    doc.get_by_role('checkbox', name='W01 – Widerlagerwand West').check()
    button(doc, 'Nachweise speichern').click()
    expect(row.get_by_text('W01 – Widerlagerwand West', exact=False)).to_be_visible()
    print('05 Fotofilter, Annotation, Deckblatt, PDF-Vorschau und QS-Mehrfachzuordnung bestanden')

    # 6. Confirm CSV and GAEB replacements, preserving a previously linked item by OZ.
    nav(page, 'Leistungsverzeichnis')
    preview = import_lv(page, 'lv-tabelle.csv')
    expect(preview.get_by_text('190,25 €', exact=True)).to_be_visible()
    button(preview, 'Import bestätigen').click()
    expect(preview).to_have_count(0)
    expect(page.get_by_text('Position ohne Titel', exact=False)).to_be_visible()
    expect(page.get_by_text('Fundamentbeton C30/37', exact=False)).to_have_count(0)
    preview = import_lv(page, 'lv-tabelle.xlsx')
    expect(preview.get_by_text('190,25 €', exact=True)).to_be_visible()
    button(preview, 'Abbrechen').click()
    rib = directory / 'probe.ribx81'
    with ZipFile(rib, 'w') as archive:
        archive.write(fixtures / 'lv-gaeb.x83', arcname='data/lv.x81')
    field(page, 'LV importieren / ersetzen').set_input_files(rib)
    preview = dialog(page, 'LV-Importvorschau')
    expect(preview.get_by_text('1.234,56 €', exact=True)).to_be_visible()
    button(preview, 'Abbrechen').click()
    preview = import_lv(page, 'lv-gaeb.x83')
    sample = preview.locator('tr').filter(has_text='Probeposition Dezimalpunkt')
    expect(sample.get_by_text('1,00', exact=True)).to_be_visible()
    expect(sample.get_by_text('1.234,56 €', exact=True)).to_be_visible()
    button(preview, 'Import bestätigen').click()
    expect(preview).to_have_count(0)
    expect(page.get_by_text('Position ohne Titel', exact=False)).to_be_visible()
    expect(page.get_by_text('Fundamentbeton C30/37', exact=False)).to_have_count(0)
    button(page, '01 · Ingenieurbau').click()
    expect(button(page, '01.01 · Widerlager und Fundamente')).to_have_attribute('aria-expanded', 'false')
    button(page, '01.01 · Widerlager und Fundamente').click()
    expect(page.get_by_text('01.01.0020 · Probeposition Dezimalpunkt', exact=True)).to_be_visible()
    field(page, 'OZ oder Text suchen').fill('Fundamentbeton')
    expect(page.get_by_text('01.01.0010 · Fundamentbeton C30/37', exact=True)).to_be_visible()
    select(page, 'Vertrag', 'NT 01 · Baugrund')
    expect(button(page, '01 · Anpassung Baugrund')).to_have_attribute('aria-expanded', 'false')
    nav(page, 'Abrechnung')
    expect(page.get_by_text('01.01.0010 · Fundamentbeton C30/37', exact=True).first).to_be_visible()
    print('06 CSV, XLSX- und RIBX81-Vorschau, GAEB-Menge 1 und Preis 1.234,56, Baum und OZ-Verknüpfung bestanden')

    # 7. Save a draft, close the tab, then finish it on a separate tab.
    nav(page, 'Planviewer')
    select(page, 'Plan', 'demo-plan-0')
    button(page, 'Einpassen').click()
    expect(pin).to_be_visible()
    pin.click()
    button(page, 'Leistung erfassen').click()
    entry = dialog(page, 'Leistung erfassen')
    button(entry, 'LV-Position').click()
    choose = dialog(page, 'LV-Position wählen')
    field(choose, 'Position suchen').fill('Fundamentbeton')
    button(choose, 'Wählen').click()
    select(entry, 'Abrechnungszettel', 'demo-slip-1')
    field(entry, 'Zuwachsmenge').fill('84,00')
    field(entry, 'Erläuterung').fill('Abnahme Fundament West neu')
    open_multi(entry, 'Nachweise verknüpfen')
    entry.get_by_role('checkbox', name='Frischbetonprüfung C30/37 · F01').check()
    entry.get_by_role('checkbox', name='Feldaufmaß erfassen').check()
    field(entry, 'Maße').fill('14,00 × 5,00 × 1,20 m')
    field(entry, 'Berechnung').fill('14,00 × 5,00 × 1,20 = 84,00 m³')
    select(entry, 'Skizzenfoto', 'demo-photo-0')
    button(entry, 'Foto in Skizze einfügen').click()
    expect(entry.locator('.sketch-board image')).to_have_count(1)
    expect(entry.get_by_role('status')).to_have_text('Lokal gesichert')
    page.close()
    page = visit(workspace)
    button(page, 'Weiterbearbeiten').click()
    entry = dialog(page, 'Leistung erfassen')
    expect(field(entry, 'Zuwachsmenge')).to_have_value('84,00')
    expect(field(entry, 'Abrechnungszettel')).to_have_value('demo-slip-1')
    expect(button(entry, 'LV-Position')).to_contain_text('01.01.0010')
    expect(field(entry, 'Berechnung')).to_have_value('14,00 × 5,00 × 1,20 = 84,00 m³')
    expect(entry.locator('.sketch-board image')).to_have_count(1)
    open_multi(entry, 'Pläne verknüpfen')
    expect(entry.get_by_role('checkbox', name='Lageplan und Fundament West')).to_be_checked()
    open_multi(entry, 'Nachweise verknüpfen')
    expect(entry.get_by_role('checkbox', name='Frischbetonprüfung C30/37 · F01')).to_be_checked()
    button(entry, 'Leistung speichern').click()
    expect(entry).to_have_count(0)
    nav(page, 'Abrechnung')
    select(page, 'Abrechnungszettel', 'demo-slip-1')
    expect(page.locator('.list-row').filter(has_text='Abnahme Fundament West neu')).to_contain_text('Feldaufmaß 9')
    print('07 Tab geschlossen, Entwurf samt 84,00 m³, Zettel, OZ, Anlagen, Foto und neuer Nummer 9 bestanden')

    another = visit(workspace)
    nav(another, 'Abrechnung')
    select(another, 'Abrechnungszettel', 'demo-slip-1')
    marker = 'Abnahme Fundament West neu'
    button(page.locator('.list-row').filter(has_text=marker), 'Bearbeiten').click()
    button(another.locator('.list-row').filter(has_text=marker), 'Bearbeiten').click()
    first = dialog(page, 'Leistung erfassen')
    second = dialog(another, 'Leistung erfassen')
    field(first, 'Zuwachsmenge').fill('87,00')
    expect(first.get_by_role('status')).to_have_text('Lokal gesichert')
    field(second, 'Zuwachsmenge').fill('89,00')
    expect(second.get_by_role('status')).to_contain_text('in einem anderen Fenster geändert')
    button(second, 'Editor schließen').click()
    another.close()
    button(first, 'Entwurf verwerfen').click()
    button(dialog(page, 'Bitte bestätigen'), 'Entwurf verwerfen').click()
    expect(first).to_have_count(0)
    expect(page.locator('.list-row').filter(has_text=marker)).to_contain_text('84,00 m³')
    print('07 Zusatz: konkurrierende Entwurfsbearbeitung blockiert; gespeicherte Menge bleibt gültig')

    # 8. Deliberately introduce broken legacy/test data, then repair it via the review UI.
    select(page, 'Abrechnungszettel', 'demo-slip-0')
    mutate_sample(page)
    page.reload()
    nav(page, 'Abrechnung')
    button(page, 'Ausgabe prüfen').click()
    review = dialog(page, 'Abrechnungsausgabe prüfen')
    problem = review.locator('tr').filter(has_text='fehlt-in-abnahme')
    expect(problem.get_by_text('Anlage fehlt: fehlt-in-abnahme', exact=True)).to_be_visible()
    expect(problem.get_by_text('Menge fehlt oder ist ungültig.', exact=True)).to_be_visible()
    expect(button(review, 'PDF exportieren')).to_be_disabled()
    button(problem, 'Bearbeiten').click()
    entry = dialog(page, 'Leistung erfassen')
    open_multi(entry, 'Pläne verknüpfen')
    entry.get_by_role('checkbox', name='Fehlende Anlage · fehlt-in-abnahme').click()
    button(entry, 'Leistung speichern').click()
    expect(entry).to_have_count(0)
    button(page, 'Ausgabe prüfen').click()
    review = dialog(page, 'Abrechnungsausgabe prüfen')
    expect(button(review, 'PDF exportieren')).to_be_disabled()
    review.get_by_role('checkbox', name='Mengenhinweise bestätigen und mit offenen Mengen exportieren').check()
    pdf = download(review, page, 'PDF exportieren', directory)
    pdf_contents = pdf_text(pdf)
    assert 'Feldaufmaß Nr. 1' in pdf_contents and 'Lieferschein' in pdf_contents and 'Aufgestellt / Datum' in pdf_contents
    archive = download(review, page, 'ZIP exportieren', directory)
    with ZipFile(archive) as result:
        names = result.namelist()
        assert 'Abrechnungszuarbeit.pdf' in names and 'Abrechnungsdaten.json' in names
        for folder in ['Feldaufmasse/', 'Pläne/', 'Qualitätsnachweise/', 'Fotos/']:
            assert any(name.startswith(folder) and name != folder for name in names), names
        assert result.read('Abrechnungszuarbeit.pdf').startswith(b'%PDF')
        manifest = json.loads(result.read('Abrechnungsdaten.json'))
        assert manifest['format'] == 'sbau.akte-billing-1'
        assert any(row['oz'] == '01.01.0010' and row['measure']['no'] == 1 for row in manifest['entries'])
    button(review, 'Schließen').click()
    print('08 Prüfzeile, Bearbeitungssprung, blockierter Export, Mengenfreigabe sowie PDF-/ZIP-Inhalt bestanden')

    # 9. Round trip plus reset isolated from the test project.
    nav(page, 'Dashboard')
    button(page, 'Leistung erfassen').click()
    entry = dialog(page, 'Leistung erfassen')
    field(entry, 'Erläuterung').fill('Entwurf für Sicherungsprüfung')
    field(entry, 'Zuwachsmenge').fill('12,50')
    expect(entry.get_by_role('status')).to_have_text('Lokal gesichert')
    button(entry, 'Später weiterbearbeiten').click()
    page.locator('.topbar summary').get_by_text('Projekt', exact=True).click()
    backup = download(page, page, 'Projektsicherung exportieren', directory)
    payload = json.loads(backup.read_text())
    assert payload['project']['counter'] == 10 and len(payload['data']['drafts']) == 1
    assert any(file['mime'] == 'image/jpeg' and len(file['base64']) > 1000 for file in payload['data']['files'])
    blank = context(viewport={'width': 1300, 'height': 960})
    imported = visit(blank)
    field(imported, 'Sicherung importieren').set_input_files(backup)
    expect(imported.get_by_role('heading', name='EÜ Lindenstraße – Neustadt')).to_be_visible()
    button(imported, 'Weiterbearbeiten').click()
    entry = dialog(imported, 'Leistung erfassen')
    expect(field(entry, 'Zuwachsmenge')).to_have_value('12,50')
    button(entry, 'Später weiterbearbeiten').click()
    imported.locator('.topbar summary').get_by_text('Projekt', exact=True).click()
    roundtrip = json.loads(download(imported, imported, 'Projektsicherung exportieren', directory).read_text())
    assert payload == roundtrip
    blank.close()
    page.locator('.topbar summary').get_by_text('Projekt', exact=True).click()
    button(page, 'Musterprojekt zurücksetzen').click()
    button(dialog(page, 'Bitte bestätigen'), 'Musterprojekt zurücksetzen').click()
    expect(page.get_by_text('Keine offenen Leistungsentwürfe.', exact=True)).to_be_visible()
    expect(page.get_by_text('8 Feldaufmaße', exact=False)).to_be_visible()
    expect(button(page, 'Übungen starten')).to_be_visible()
    button(page, 'sbau.akte Startseite').click()
    expect(page.get_by_role('heading', name='Separates Abnahmeprojekt')).to_be_visible()
    print('09 JSON-Rundlauf in leerem Profil inkl. Binärdaten, IDs, Zähler und Entwurf exakt, Demo-Reset isoliert')

    # 10. Simulated form factors and touch input.
    for width, height in [(390, 844), (844, 390), (820, 1180), (1180, 820)]:
        mobile = context(viewport={'width': width, 'height': height}, device_scale_factor=2, has_touch=True, is_mobile=True)
        simulated = visit(mobile)
        button(simulated, 'Musterprojekt öffnen').tap()
        expect(simulated.get_by_role('heading', name='EÜ Lindenstraße – Neustadt')).to_be_visible()
        assert simulated.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
        menu = simulated.locator('.header-menu').filter(has_text='Bereiche').first
        menu.locator('summary').tap()
        require = menu.get_by_role('button', name='Projekteinstellungen')
        expect(require).to_be_visible()
        require.tap()
        expect(simulated.get_by_role('heading', name='Projekteinstellungen')).to_be_visible()
        assert simulated.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
        menu.locator('summary').tap()
        menu.get_by_role('button', name='Planviewer', exact=True).tap()
        expect(simulated.get_by_text('Seite 1 / 2', exact=True)).to_be_visible()
        expect(button(simulated, 'Nächste Seite')).to_be_visible()
        button(simulated, 'Nächste Seite').tap()
        expect(simulated.get_by_text('Seite 2 / 2', exact=True)).to_be_visible()
        expect(simulated.get_by_label('Gerenderte Planseite')).to_have_attribute('data-rendered-page', '2')
        assert simulated.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
        if width == 820:
            touch = mobile.new_cdp_session(simulated)
            box = simulated.locator('.plan-board').bounding_box()
            x, y = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
            def fingers(distance):
                return [{'x': x - distance, 'y': y, 'id': 1}, {'x': x + distance, 'y': y, 'id': 2}]
            touch.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': fingers(38)})
            for distance in [59, 81, 103]:
                touch.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': fingers(distance)})
            touch.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
            expect(simulated.locator('.viewer .tools').first.get_by_text('271 %', exact=True)).to_be_visible()
        mobile.close()
    print('10 Chromium-Touchsimulation 390×844, 844×390, 820×1180 und 1180×820 bestanden')
    assert not errors, errors
    workspace.close()


if __name__ == '__main__':
    server = ThreadingHTTPServer(('127.0.0.1', 0), partial(PagesHandler, directory=root / 'dist'))
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as pw, tempfile.TemporaryDirectory() as tmp:
            executable = os.getenv('CHROMIUM_EXECUTABLE')
            browser = pw.chromium.launch(executable_path=executable, args=['--no-sandbox'])
            print('Chromium', browser.version, flush=True)
            execute(browser, f'http://127.0.0.1:{server.server_port}', Path(tmp))
            browser.close()
    finally:
        server.shutdown()
