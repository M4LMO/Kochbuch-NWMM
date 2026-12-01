# Kochbuch

Unser eigenes Rezeptbuch: Rezepte von Hand erfassen, schnell suchen (Titel, Zutaten, Kategorien), Portionen umrechnen und mit dem Handy im Kochmodus nachkochen.

- **App:** statische Web-App (HTML/JS), läuft auf GitHub Pages, auf dem Handy als App auf den Homescreen legbar
- **Daten:** privat in Supabase (Login nötig). Im Repo liegen **keine** Rezepte, nur der Code.

## Einrichtung (einmalig, ca. 10 Minuten)

### 1. Supabase-Projekt anlegen
1. Auf <https://supabase.com> mit GitHub anmelden → **New project** (Name z.B. `kochbuch`, Region *Central EU (Zurich)* oder *Frankfurt*, ein DB-Passwort setzen und gut aufbewahren).
2. Links **SQL Editor** → **New query** → Inhalt von [`supabase/schema.sql`](supabase/schema.sql) einfügen → **Run**.

### 2. Registrierung sperren und die zwei Konten anlegen
1. **Authentication → Sign In / Providers**: *Allow new users to sign up* **ausschalten**. *Email* bleibt aktiv.
2. **Authentication → Users → Add user → Create new user**: E-Mail + Passwort eingeben, *Auto Confirm User* anhaken. Für beide Personen wiederholen.

### 3. Zugangsdaten in die App eintragen
1. **Project Settings → API** (bzw. *Data API* / *API Keys*): **Project URL** und den **anon / publishable key** kopieren.
2. In [`config.js`](config.js) eintragen und committen. Der anon-Key darf öffentlich sein; ohne Login sieht man nichts.

### 4. GitHub Pages
Repo → **Settings → Pages** → *Source: Deploy from a branch* → Branch `main`, Ordner `/ (root)` → **Save**.
Nach 1–2 Minuten läuft die App unter `https://m4lmo.github.io/Kochbuch-NWMM/`.

### 5. Rezepte importieren
In der App anmelden → ⚙️ **Einstellungen → Rezepte importieren** → die Datei `rezepte-import.json` wählen (16 Rezepte inkl. Bilder).

### 6. Aufs Handy
- **iPhone (Safari):** Teilen → *Zum Home-Bildschirm*
- **Android (Chrome):** ⋮ → *App installieren* / *Zum Startbildschirm hinzufügen*

## Bedienung
| | |
|---|---|
| Suchen | Mehrere Wörter = alle müssen vorkommen (z.B. `poulet reis`). Umlaute egal (`hornli` findet *Hörnli*). |
| Filter | Kategorien-Chips und *≤ 30 min* oben antippen |
| Portionen | im Rezept bei *Zutaten* mit − / + umrechnen |
| Abhaken | Zutaten und Schritte antippen → durchgestrichen |
| Kochmodus | ein Schritt pro Seite, grosse Schrift, Bildschirm bleibt an, wischen oder *Weiter*. Zutaten über das Listen-Symbol oben rechts |
| Neues Rezept | **+** unten rechts. In der Zutatenliste springt *Enter* von Menge → Zutat → neue Zeile. *Text einfügen* übernimmt eine kopierte Zutatenliste |
| Backup | Einstellungen → *Exportieren* (JSON inkl. Bilder), gelegentlich machen |

## Dateien
- `index.html`, `style.css`: Oberfläche
- `app.js`: Ansichten (Liste, Rezept, Kochmodus, Editor, Einstellungen)
- `db.js`: Datenzugriff (Supabase oder Demo-Modus im Browser, wenn `config.js` leer ist)
- `util.js`: Suche, Mengen umrechnen, Bilder verkleinern
- `sw.js`, `manifest.webmanifest`, `icons/`: Offline-Fähigkeit und App-Icon
- `supabase/schema.sql`: Datenbank-Tabellen und Zugriffsregeln
