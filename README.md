# sbau.akte 0.40.8

Lokal speichernde Baustellenakte für Planablage, Bestandsplanung, Fotodokumentation, Qualitätsnachweise und Abrechnungsvorbereitung. Eigenständige Implementierung nach dem Masterprompt. Das Projekt **EÜ Lindenstraße – Neustadt** und sämtliche enthaltenen Medien und Beträge sind fiktiv. Die sechs Baustellenfotos wurden synthetisch erzeugt.

## Start

Node.js 22 oder neuer und npm verwenden.

```sh
npm ci
npm run dev
```

Die im Terminal ausgegebene localhost-Adresse öffnen. Für die Produktionsfassung:

```sh
npm run build
npm run preview
```

`npm run build` führt auch die TypeScript-Prüfung aus. `dist/` kann mit einem statischen HTTP-Server im Stammverzeichnis oder innerhalb eines Repository-Unterpfads ausgeliefert werden. Bei einem Unterpfad die URL mit abschließendem Schrägstrich öffnen. In GitHub unter **Settings → Pages → Source** die Option **GitHub Actions** wählen. Der Workflow baut den Branch `main` und stellt den Inhalt von `dist/` bereit.

## Lokale Daten

Die Anwendung speichert Projektdaten und Originaldateien in IndexedDB. Browserprofil und Origin bestimmen den Zugriff auf diese Daten. Ein Wechsel von localhost zu GitHub Pages erfordert einen Projektexport und Rückimport. Auch über verschiedene Pfade derselben Origin bleibt dieselbe Datenbank sichtbar. Browserdaten können durch Browserbereinigung, privaten Modus oder Speicherdruck verloren gehen. Projektsicherungen deshalb regelmäßig herunterladen.

Die Webdateien müssen beim Kaltstart vom statischen Server oder aus dem Browsercache geladen werden können. Ohne Service Worker gibt es keine garantierte Wiederöffnung ohne Netz und keine installierbare PWA. Die Datenverarbeitung und Exporte laufen lokal. Keine Benutzerkonten, Upload-Server oder OneDrive-/SharePoint-Synchronisierung.

## Sicherungsformat und Austausch

Projekt-JSON verwendet das eigenständige Format `sbau.akte-independent-1`. Es enthält Projektdaten unter `project` und die getrennten Tabellen unter `data`. Originaldateien enthalten Dateiname, MIME-Typ, Datum und Base64-Daten. Zuordnungen verwenden stabile IDs. Auch aktive Planrevision, Prüfmerkmale, Feldaufmaßzähler und offene Leistungsentwürfe sind enthalten. Der Rückimport prüft IDs, Beziehungen und Projektgrenzen und arbeitet transaktional. Vor dem Überschreiben fragt die App nach.

Sicherungen aus dem Referenzformat `sbau.akte-0.40.5` und die älteren Referenz-Formate werden mangels Referenzschema in dieser eigenständigen Version nicht gelesen. Der strukturierte Abrechnungsexport hat die Kennung `sbau.akte-billing-1`. Ein Backup ist die richtige Wahl für den vollständigen Projekttransfer.

## Bedienung

- Den Einstieg **Musterprojekt öffnen** wählen oder ein eigenes Bauvorhaben anlegen. Das Musterprojekt enthält auch einen Rasterplan. **Übungen starten** führt durch F01, Bestandsplanung, Nachweise, Leistung und Abrechnung. Den Übungsstand kann man einklappen und fortsetzen.
- Im Planviewer arbeitet die Markierung in seitenbezogenen normalisierten Koordinaten. **Original-PDF öffnen** reicht die aktuelle Seite an den PDF-Betrachter des Browsers weiter. Beim Revisionswechsel bleiben Markierungen auf ihren Seiten erhalten. Bei stark verändertem Planinhalt sollten Lage und Bezug der bisherigen Markierungen geprüft werden.
- Im Leistungseditor wird nach Änderungen der lokale Entwurfsstatus angezeigt. Für einen zuverlässigen Browserwechsel zuerst **Lokal gesichert** abwarten. Die gespeicherte Leistung bleibt bis zum nächsten expliziten Speichern für die Abrechnung gültig.
- In `public/demo/` liegen neben den Plan- und Nachweisdateien auch Test-LV für CSV, XLSX und GAEB. CSV- und Excel-Tabellen verwenden eine Kopfzeile mit mindestens `OZ`, sinnvollerweise auch `Typ`, `Kurztext`, `Einheit`, `Vertragsmenge` und `Einheitspreis`. XML-Importe erkennen GAEB-Hierarchien mit `BoQBody`, `BoQCtgy` und `Item`. Gepackte iTWO-Dateien benötigen lesbares GAEB-XML im Container.

Die ausgeführten Abnahmeprüfungen stehen in [ABNAHME.md](ABNAHME.md).
