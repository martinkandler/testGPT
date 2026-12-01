"""Regenerate the fictional PDF and raster drawing fixtures with ReportLab and Pillow."""
from pathlib import Path
from reportlab.pdfgen import canvas
from reportlab.lib import colors
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parents[1] / 'public' / 'demo'
names = ['Lageplan und Fundament West', 'Schalplan Widerlager West', 'Bewehrung Fundament West',
         'Schalplan Widerlager Ost', 'Bewehrung Fundament Ost', 'Stahlüberbau Gesamtansicht',
         'Lagerdetail', 'Flügelwände', 'Entwässerungsplan', 'Gleisachsen',
         'Straßenquerschnitt', 'Abdichtungsdetail']
navy = colors.HexColor('#172b47')
muted = colors.HexColor('#5b6d84')
blue = colors.HexColor('#2d65a6')

def header(c, index, title, size=(840, 594), revision='01', page='1'):
    w, h = size
    c.setStrokeColor(navy)
    c.rect(23, 23, w-46, h-46)
    c.setFillColor(navy)
    c.setFont('Helvetica-Bold', 17)
    c.drawString(43, h - 49, title)
    c.setFont('Helvetica', 10)
    c.drawString(43, h - 66, 'EÜ Lindenstraße – Neustadt  |  fiktives Musterprojekt')
    c.line(23, 92, w-23, 92)
    c.setFont('Helvetica-Bold', 12)
    c.drawString(41, 69, 'FIKTIVER MUSTERPLAN · NICHT ZUR AUSFÜHRUNG')
    c.setFont('Helvetica', 10)
    c.drawString(41, 49, f'ELN-{index:02}   |   Revision {revision}   |   Blatt {page}   |   Maßstab schematisch')
    c.drawString(w-191, 49, 'Ingenieurbau · 18.06.2026')

def dim(c, x1, y1, x2, y2, label):
    c.setStrokeColor(blue); c.setFillColor(blue); c.setLineWidth(.6)
    c.line(x1, y1, x2, y2)
    for x, y in [(x1,y1),(x2,y2)]:
        c.line(x-4,y-4,x+4,y+4)
    c.setFont('Helvetica', 9)
    c.drawCentredString((x1+x2)/2, (y1+y2)/2+7, label)

def structure(c, mode, page):
    c.setFillColor(muted); c.setFont('Helvetica-Bold', 13)
    c.drawString(62, 479, 'GRUNDRISS  /  ACHSEN A–D' if page == '1' else 'FUNDAMENT F01  /  SCHNITT UND ABMESSUNGEN')
    c.setLineWidth(.5); c.setStrokeColor(colors.HexColor('#e5eaf2'))
    for x in range(56, 794, 23): c.line(x, 109, x, 452)
    for y in range(109, 454, 23): c.line(56, y, 796, y)
    c.setStrokeColor(navy); c.setLineWidth(1.8)
    if page == '2':
        c.setFillColor(colors.HexColor('#dce8f4')); c.rect(205, 244, 330, 123, fill=1)
        c.setDash(5, 3); c.line(150, 305, 592, 305); c.setDash()
        c.setFillColor(navy); c.setFont('Helvetica-Bold', 14); c.drawString(232, 331, 'F01  ·  Fundament West')
        c.setFont('Helvetica', 11); c.drawString(232, 275, 'Stahlbeton C30/37 · 14,00 × 5,00 × 1,20 m')
        dim(c,205,391,535,391,'14,00 m'); dim(c, 555,244,555,367,'5,00 m')
        c.rect(205, 167, 330, 28); dim(c, 566,167,566,195,'1,20 m')
    elif mode != 1:
        detail(c, mode)
    else:
        left = 179 + (mode % 4) * 13
        right = 603 - (mode % 3) * 13
        c.setFillColor(colors.HexColor('#e0e9f4')); c.rect(left, 231, 103, 140, fill=1); c.rect(right, 231, 103, 140, fill=1)
        for offset in range(0, 76, 19):
            c.line(left-65, 263+offset, right+173, 263+offset)
        c.setFillColor(navy); c.setFont('Helvetica-Bold', 10)
        c.drawString(left, 386, 'Widerlager West'); c.drawString(right, 386, 'Widerlager Ost')
        dim(c, left, 420, right+103, 420, f'{22+mode},00 m')
        dim(c, left, 209, left+103, 209, '5,00 m')
        for idx, x in enumerate([left, left+103, right, right+103]):
            c.setStrokeColor(muted); c.circle(x, 445, 8)
            c.drawCentredString(x,442,chr(65+idx))

def detail(c, mode):
    concrete = colors.HexColor('#dce8f4')
    steel = colors.HexColor('#87a6c1')

    def label(x, y, text):
        c.setFillColor(navy)
        c.setFont('Helvetica', 10)
        c.drawString(x, y, text)

    def rect(x, y, w, h, fill=concrete):
        c.setStrokeColor(navy)
        c.setFillColor(fill)
        c.setLineWidth(1.3)
        c.rect(x, y, w, h, fill=1)

    if mode in (2, 4):
        left = 280 if mode == 2 else 308
        rect(187, 165, 470, 48)
        rect(left, 213, 106, 175)
        c.line(left+106, 285, 578, 213)
        c.line(left+106, 303, 601, 213)
        label(207, 183, 'Fundamentplatte C30/37')
        label(left+13, 332, 'Wandstiel')
        label(509, 284, 'Hinterfüllung')
        dim(c, 187, 141, 657, 141, '14,00 m' if mode == 2 else '13,50 m')
        dim(c, 688, 165, 688, 213, '1,20 m')
        dim(c, left, 417, left+106, 417, '1,80 m')
    elif mode in (3, 5):
        rect(155, 190, 540, 195)
        c.setStrokeColor(blue); c.setLineWidth(.9)
        for x in range(169, 685, 24): c.line(x, 201, x, 374)
        for y in range(204, 377, 19): c.line(168, y, 681, y)
        c.setStrokeColor(navy); c.setLineWidth(2)
        c.roundRect(174, 207, 502, 160, 12, fill=0)
        label(162, 419, 'Obere Lage: Ø 20 / 15 cm · B500B' if mode == 3 else 'Obere Lage: Ø 16 / 15 cm · B500B')
        label(162, 158, 'Betondeckung cnom = 55 mm · Anschlüsse im Schalplan')
        dim(c, 155, 128, 695, 128, '14,00 m' if mode == 3 else '13,50 m')
    elif mode == 6:
        for y in (209, 364):
            rect(140, y, 555, 23, steel)
        for x in (154, 283, 411, 539, 670):
            rect(x, 232, 15, 132, steel)
        label(147, 403, 'Hauptträger Nord · Stahl S355')
        label(147, 192, 'Hauptträger Süd')
        label(416, 288, 'Q01')
        dim(c, 140, 155, 695, 155, '25,00 m zwischen Achsen')
    elif mode == 7:
        rect(264, 173, 312, 44)
        rect(303, 217, 234, 19, steel)
        for y in range(237, 291, 11): rect(322, y, 196, 8, steel)
        rect(302, 296, 236, 20, steel)
        rect(272, 316, 296, 29)
        for x in (325, 516):
            c.line(x, 216, x, 186)
            c.circle(x, 187, 3)
        label(537, 270, 'Elastomerschichten')
        label(328, 191, 'Lagersockel C35/45')
        dim(c, 302, 377, 538, 377, '460 mm')
    elif mode == 8:
        rect(305, 247, 215, 72)
        for points in [[(305,247),(197,151),(176,175),(305,290)],[(520,247),(627,151),(650,174),(520,290)]]:
            c.setFillColor(concrete); c.setStrokeColor(navy)
            polygon = c.beginPath()
            polygon.moveTo(*points[0])
            for point in points[1:]: polygon.lineTo(*point)
            polygon.close()
            c.drawPath(polygon, fill=1)
        label(359, 277, 'Widerlagerwand')
        label(139, 210, 'Flügel West')
        label(612, 210, 'Flügel Ost')
        dim(c, 176, 128, 650, 128, '18,40 m lichte Öffnung')
    elif mode == 9:
        c.setStrokeColor(blue); c.setLineWidth(3)
        c.lines([(173,342,570,342),(570,342,570,205),(570,205,705,205),(302,342,302,236),(302,236,191,236)])
        for x,y,mark in [(173,342,'S1'),(302,342,'S2'),(570,342,'S3'),(570,205,'S4'),(705,205,'S5'),(191,236,'E1')]:
            c.setFillColor(concrete); c.circle(x,y,11,fill=1)
            label(x-7,y+18,mark)
        label(341, 361, 'Drainage DN 100 · Gefälle 1,5 %')
        label(602, 181, 'Anschluss Bestand DN 150')
        dim(c, 173, 398, 570, 398, '23,60 m')
    elif mode == 10:
        for y in (236, 269, 342, 375):
            c.setStrokeColor(navy)
            path = c.beginPath(); path.moveTo(98,y-32)
            path.curveTo(275,y+37,456,y+12,744,y)
            c.drawPath(path)
        c.setDash(4,4); c.setStrokeColor(blue)
        c.line(97,250,744,250); c.line(97,356,744,356); c.setDash()
        label(566, 397, 'Gleisachse 1')
        label(566, 295, 'Gleisachse 2')
        dim(c, 754, 250, 754, 356, '4,50 m')
    elif mode == 11:
        rect(117, 244, 608, 35, steel)
        rect(148, 214, 546, 30)
        rect(117, 185, 608, 29)
        c.setStrokeColor(colors.white); c.setDash(5,5)
        c.line(413,259,473,259); c.setDash()
        label(179, 300, 'Fahrbahn')
        label(576, 300, 'Gehweg')
        label(250, 194, 'Ungebundene Tragschicht')
        dim(c, 117, 366, 725, 366, '11,50 m Gesamtquerschnitt')
        dim(c, 117, 334, 554, 334, '7,00 m Fahrbahn')
    elif mode == 12:
        for y,h,shade in [(175,70,concrete),(245,6,navy),(251,8,blue),(259,31,steel),(290,35,concrete)]:
            rect(156,y,471,h,shade)
        label(164, 196, 'Stahlbetonplatte')
        label(164, 301, 'Schutzschicht')
        label(646, 251, 'Dichtungslage')
        label(646, 231, 'Grundierung')
        dim(c, 156, 354, 627, 354, 'Detail A–A · Aufbau schematisch')
    label(67, 111, 'Fiktive Darstellung · Maße und Bauteilkennzeichen dienen der Bedienübung')


for index, title in enumerate(names, 1):
    output = canvas.Canvas(str(root / f'plan-{index:02}.pdf'), pagesize=(840, 594))
    for page in (['1', '2'] if index == 1 else ['1']):
        header(output, index, title, page=page)
        structure(output, index, page)
        output.showPage()
    output.save()
draft = canvas.Canvas(str(root / 'plan-01-vorabzug.pdf'), pagesize=(840, 594))
for page in ('1','2'):
    header(draft,1,names[0],revision='V0 – Vorabzug',page=page)
    structure(draft,1,page)
    draft.showPage()
draft.save()
for filename, title, rows in [
    ('betonpruefung.pdf', 'Frischbetonprüfung · Fundament West', [('Bauteil','F01 – Fundament West'),('Betonsorte','C30/37'),('Konsistenz','F3 · Ausbreitmaß 480 mm'),('Frischbetontemperatur','19 °C'),('Probenahme','18.06.2026 · 09:20'),('Prüfstatus','Fiktiver Datensatz zur Bedienübung')]),
    ('lieferschein.pdf', 'Betonlieferschein · Einzellieferung', [('Lieferschein','Muster L-016'),('Einbauort','F01 – Fundament West'),('Betonsorte','C30/37'),('Liefermenge','8,00 m³ (ein Fahrzeug)'),('Gesamtaufmaß Bauteil','84,00 m³'),('Lieferung','18.06.2026 · 08:55')]),
    ('feldaufmass.pdf', 'Feldaufmaß Nr. 1 · Fundament West', [('LV','01.01.0010 Fundamentbeton C30/37'),('Gewerk','Ingenieurbau'),('Maße','14,00 m × 5,00 m × 1,20 m'),('Menge','84,00 m³'),('Bauteil','F01 – Fundament West'),('Erfasst am','18.06.2026')]),
]:
    c = canvas.Canvas(str(root / filename), pagesize=(595,842))
    c.setFillColor(navy); c.setFont('Helvetica-Bold', 20); c.drawString(43, 762, title)
    c.setFont('Helvetica', 12); c.drawString(43, 735, 'EÜ Lindenstraße – Neustadt')
    c.setFillColor(blue); c.drawString(43, 712, 'FIKTIV · ÜBUNGSDATEI')
    for idx, (key, value) in enumerate(rows):
        y = 665 - 38 * idx
        c.setFillColor(colors.HexColor('#e9f0f8')); c.rect(43, y-12, 509, 30, fill=1, stroke=0)
        c.setFillColor(navy); c.drawString(55,y,key); c.drawString(228,y,value)
    c.setStrokeColor(navy); c.line(43,200,246,200); c.line(350,200,552,200)
    c.drawString(43,182,'Aufgestellt'); c.drawString(350,182,'Geprüft')
    c.save()

img = Image.new('RGB', (1100,690),'#f8fafc')
d = ImageDraw.Draw(img)
for x in range(42, 1060, 23): d.line((x,85,x,620),fill='#e2e8f0')
for y in range(85, 620, 23): d.line((42,y,1060,y),fill='#e2e8f0')
d.rectangle((45,45,1055,645),outline='#172b47',width=3)
d.rectangle((220,230,880,500),fill='#dce8f4',outline='#245bb3',width=5)
for y in range(270,500,40): d.line((245,y,855,y),fill='#245bb3',width=3)
d.text((65,61),'EUE LINDENSTRASSE | RASTERPLAN | FIKTIV',fill='#172b47')
d.text((65,620),'ELN-B01 | BAUSTELLENEINRICHTUNG | NICHT ZUR AUSFUEHRUNG',fill='#172b47')
img.save(root / 'bildplan.png')
