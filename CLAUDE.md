# CLAUDE.md

**Capkick** — rundenbasierter Tischfußball mit Kronkorken. PWA im Hochformat, Vanilla JS als ES-Module, Canvas, kein Bundler, kein Framework. Hosting: GitHub Pages.

| Datei | Aufgabe |
|---|---|
| `js/physics.js` | Deterministische Physik. **Nur `+ - * /` und `Math.sqrt`** (Test erzwingt das): im Online-Modus wird nur der Schuss verschickt, jedes Gerät rechnet selbst. `worldHash` zum Abgleich. Jede Änderung hier macht alte und neue Versionen online unverträglich. |
| `js/match.js` | Regeln als reine Zustandsmaschine, Zeit in Physik-Schritten (`tick`, 1/120 s). `flick` rundet auf ganze Zahlen = genau das, was verschickt wird. |
| `js/bot.js` | `brainFor(können 0..1)` stellt alles stufenlos ein: Zahl der Ideen, überblickte Korken, Streuung, Abwehr, Antwort des Gegners. Zufall und Charakter je Partie sind Absicht (nie zweimal gleich). `think` ist ein Generator und liefert nebenbei die bisher beste Idee; nach 4 s nimmt die App diese. |
| `js/league.js` | Ligen als reine Logik: Einsätze (`stakeOf`, BigInt, ohne Ende), Bot-Können je Liga (`skillOf`), Aufstieg (doppelter Einsatz der nächsten Liga + ab Liga 3 drei Siege in Folge oder 6 aus 10), Vorschlag der passenden Liga (`suggest`), Kontostand. `enter` zieht den Einsatz beim Anstoß ab, `settle` rechnet genau einmal ab. Gespeichert unter `ck_career`; `career.open` ist die laufende Partie samt Spielstand (nach jedem Schuss und Zug gesichert), damit Schließen weder rettet noch bestraft. |
| `js/config.js` | Formationen, Teams, Regeln, Trikot-Kontrast (`kitsFor`). |
| `js/art.js` | Korken und Wappen als Pfade für Canvas und SVG. |
| `js/render.js` `js/audio.js` `js/i18n.js` `js/storage.js` `js/app.js` | Zeichnen, erzeugte Klänge, Texte (de/en), Einstellungen (`ck_`), Bildschirme und Eingabe. |

## Entscheidungen des Nutzers
- Zielgruppe Freunde, kostenlos, ohne Werbung. Keine Namen, Wappen oder Grafiken echter Vereine oder von Miniclip.
- Teams sind nur Optik, nie stärker. Alle Formationen frei. Zielhilfe nur kurzer Pfeil. Kein 2 gegen 2. Kein asynchroner Modus.
- Zeit pro Zug einstellbar, Standard 15 s. Sieg nach 1/2/3 Toren oder 3 Minuten, Standard 2 Tore.
- Bot und Mehrspieler sind getrennte Modi. Einsatz = **Kronkorken**, in Ligen mit steigendem Einsatz — auch gegen den Bot. Unterste Liga ohne Einsatz (Sieg = 1 Kronkorken), dann 5, danach eigene Staffelung ohne Ende (der Sprung 5 → 50 hat den Nutzer genervt). Kein tägliches Auffüllen. Kosmetik = **Münzen**.
- Aufstieg kostet etwas Ausdauer: genug Kronkorken plus Siegserie oder positive Siegquote, in den ersten Ligen noch nicht.
- Der Bot wird von Liga zu Liga etwas stärker: ganz unten sehr leicht (will aber gewinnen), erst ab etwa Liga 50 richtig stark. Nie zweimal gleich.
- Online (Etappe 2): Firebase-Projekt von Coop Number Games, gleicher Login, eigener Datenbereich; bei Abbruch 60 s warten, dann Sieg.

## Regeln
- Gemessen (je 40 Partien, simulierte Menschen nach Zielfehler): Gelegenheitsspieler ohne Übung (0,08 rad) gewinnen in Liga 1 rund 80 %, geübte (0,04) in Liga 12 rund 75 % und in Liga 20 rund 43 %, sehr gute (0,015) in Liga 30 rund 70 % und in Liga 41 rund 15 %.
- Alle Texte über `t()` in beiden Sprachen. Jede neue Datei in `ASSETS` von `sw.js`. Version in `package.json` und `sw.js` gleich halten (Test).
- Neue Formation oder geänderte Physik: Können-Abstände und Anstoßtore neu messen (`bot.test.js`).
- Arbeitsweise: PR gegen `main`, nach grünen Tests selbst mergen und veröffentlichen.
