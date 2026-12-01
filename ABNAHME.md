# Abnahme sbau.akte 0.40.8

Eigenständige Neuimplementierung anhand des Masterprompts. Die Vergleichsdateien und der Referenzquellcode waren für diese Umsetzung nicht beigefügt. Pläne und Unterlagen sind fiktive, fachlich schematische Muster. Das Firmenbranding verwendet ein für dieses Paket erstelltes Wortbild.

| Nr. | Ergebnis | Ausgeführte Testumgebung | Offene Abweichung |
| --- | --- | --- | --- |
| 1 | Installation, Strict-TypeScript, Entwicklungsserver und Produktions-Build. Build im Wurzelverzeichnis und unter `/sbau-akte/` geladen. Unterpfad mit App-Icon, Firmenwortbild, PDF-Worker und Demo-Medien geprüft. | Lokales Linux, Node.js 24.22.3, npm 11.19.1, Chromium 158, statischer HTTP-Server | GitHub-Actions-Workflow enthalten. Auf GitHub Pages selbst wurde keine Veröffentlichung ausgeführt. |
| 2 | Projekt erstellt und erneut geöffnet. Zwei Bauwerke und zwei Bauteile angelegt, denselben Plan allen vier Objekten zugeordnet, neues Original hinzugefügt und frühere Revision wieder aktiviert. | Chromium 158, IndexedDB | Kein weiterer offener Punkt im geprüften Ablauf. |
| 3 | Auf Blatt 2 am F01-Marker tief gezoomt, über den Marker verschoben, F01 geöffnet. Seite, Zoom und Markerposition nach Rückkehr verglichen. Rasterplan und Zielseite des Original-PDF-Links geprüft. | Chromium 158, Maus/Rad und PDF.js-Canvas | Linkziel bis `#page=2` geprüft. Das Verhalten externer bzw. nativer PDF-Betrachter wurde nicht separat abgenommen. |
| 4 | Drei Zeichenelemente als eine neue Bestandsänderung gespeichert und einmal in der Bauteilakte gefunden. Gruppe ausgeblendet. PDF-Datei und sichtbare Gruppen im JSON kontrolliert. | Chromium 158, lokale Downloads | Keine pixelgenaue Gegenüberstellung von Viewer und PDF. PNG und CSV sind vorhanden und nicht Bestandteil dieses automatisierten Exporttests. |
| 5 | Fotos nach Bauwerk/Bauteil gefiltert, Pfeil gespeichert, Annotation gefiltert. Fotoberichtsdeckblatt mit frei gewähltem Titel und Zuordnung geprüft. QS-PDF im Viewer geladen und zwei Bauteilen zugeordnet. | Chromium 158, PDF.js, Poppler `pdftotext` | Kamera und Apple-spezifische Bildformate wurden auf keinem physischen Gerät geprüft. |
| 6 | CSV mit Anführungszeichen und deutschen Dezimalzahlen importiert. XLSX und synthetischen RIBX81-Container in der Vorschau geprüft. GAEB-Ersatz, Mengenwert `1.000 → 1`, Preis `1234.560 → 1.234,56 €`, Standard-Zuklappung, Untertitel, Suche und erhaltene OZ-Verknüpfung geprüft. | Chromium 158, SheetJS, lokales CSV, GAEB DA XML, ZIP-Container | Keine Originaldatei aus iTWO zum Vergleich. `.ribx81` verarbeitet GAEB-XML als Einzeldatei oder im ZIP-Container. |
| 7 | F01-Entwurf mit 84,00 m³, OZ, Zettel, Nachweis, Plan und Skizzenfoto lokal gesichert. Tab geschlossen, Entwurf im Dashboard weiterbearbeitet und Feldaufmaßnummer 9 beim Speichern erhalten. Parallelbearbeitung derselben Leistung geprüft. | Zwei Chromium-Tabs desselben Browserprofils | Kein weiterer offener Punkt im geprüften Ablauf. |
| 8 | Fehlende Anlage und leere Menge simuliert. Export über Prüfzeile blockiert, Bearbeitung geöffnet, fehlerhaften Verweis entfernt und Mengenhinweis ausdrücklich bestätigt. Abrechnungs-PDF, ZIP-Struktur und JSON-Inhalt geprüft. | Chromium 158, Poppler, Python `zipfile` und `json` | Kein weiterer offener Punkt im geprüften Ablauf. |
| 9 | Projekt mit Feldaufmaß, Foto und Entwurf exportiert. In leerem Profil importiert und den gesamten erneut exportierten JSON-Inhalt einschließlich Originalbytes, Referenzen, Entwurf und Zähler verglichen. Demo zurückgesetzt und anderes Projekt auf Erhalt geprüft. | Zwei getrennte Chromium-Browserprofile, IndexedDB | Eigenständiges Format `sbau.akte-independent-1`. Referenzsicherungen und ihre Altformate sind nicht importierbar. |
| 10 | Navigation und PDF-Seitenwechsel in Smartphone- und Tablet-Auflösungen im Hoch- und Querformat. Test auf horizontalen Überlauf und simulierter Zwei-Finger-Zoom. | Chromium-Touchsimulation bei 390 × 844, 844 × 390, 820 × 1180 und 1180 × 820 Pixeln | Keine physischen iPads, Smartphones oder Stifte getestet. Safari und native Browserfunktionen wurden nicht separat abgenommen. |

Die Browserprüfungen sind mit Python Playwright, Chromium und Poppler reproduzierbar:

```sh
npm ci
npm run build
python scripts/abnahme.py
```

`CHROMIUM_EXECUTABLE` kann auf ein vorhandenes Chromium zeigen. Ansonsten verwendet Playwright seine eigene Chromium-Installation.
