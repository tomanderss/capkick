# CLAUDE.md

**Capkick** — rundenbasierter Tischfußball mit Kronkorken. PWA im Hochformat, Vanilla JS als ES-Module, Canvas, kein Bundler, kein Framework. Hosting: GitHub Pages.

| Datei | Aufgabe |
|---|---|
| `js/physics.js` | Deterministische Physik. **Nur `+ - * /` und `Math.sqrt`** (Test erzwingt das): im Online-Modus wird nur der Schuss verschickt, jedes Gerät rechnet selbst. `worldHash` zum Abgleich. Jede Änderung hier macht alte und neue Versionen online unverträglich. |
| `js/match.js` | Regeln als reine Zustandsmaschine, Zeit in Physik-Schritten (`tick`, 1/120 s). `flick` rundet auf ganze Zahlen = genau das, was verschickt wird. |
| `js/bot.js` | Bot probiert Schüsse in derselben Physik; `think` ist ein Generator (Häppchen, damit die Anzeige flüssig bleibt). |
| `js/config.js` | Formationen, Teams, Regeln, Trikot-Kontrast (`kitsFor`). |
| `js/art.js` | Korken und Wappen als Pfade für Canvas und SVG. |
| `js/render.js` `js/audio.js` `js/i18n.js` `js/storage.js` `js/app.js` | Zeichnen, erzeugte Klänge, Texte (de/en), Einstellungen (`ck_`), Bildschirme und Eingabe. |

## Entscheidungen des Nutzers
- Zielgruppe Freunde, kostenlos, ohne Werbung. Keine Namen, Wappen oder Grafiken echter Vereine oder von Miniclip.
- Teams sind nur Optik, nie stärker. Alle Formationen frei. Zielhilfe nur kurzer Pfeil. Kein 2 gegen 2. Kein asynchroner Modus.
- Zeit pro Zug einstellbar, Standard 15 s. Sieg nach 1/2/3 Toren oder 3 Minuten, Standard 2 Tore.
- Bot und Mehrspieler sind getrennte Modi. Einsatz = **Kronkorken**, nur im Mehrspieler, Tische mit verschiedenen Einsätzen als Ligen. Kosmetik = **Münzen**.
- Online (Etappe 2): Firebase-Projekt von Coop Number Games, gleicher Login, eigener Datenbereich; bei Abbruch 60 s warten, dann Sieg.

## Regeln
- Alle Texte über `t()` in beiden Sprachen. Jede neue Datei in `ASSETS` von `sw.js`. Version in `package.json` und `sw.js` gleich halten (Test).
- Neue Formation oder geänderte Physik: Botstufen und Anstoßtore neu messen (`bot.test.js`).
- Arbeitsweise: PR gegen `main`, nach grünen Tests selbst mergen und veröffentlichen.
