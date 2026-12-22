# CLAUDE.md

**Capkick** — rundenbasierter Tischfußball mit Kronkorken. PWA im Hochformat, Vanilla JS als ES-Module, Canvas, kein Bundler, kein Framework. Hosting: GitHub Pages.

| Datei | Aufgabe |
|---|---|
| `js/physics.js` | Deterministische Physik. **Nur `+ - * /` und `Math.sqrt`** (Test erzwingt das): im Online-Modus wird nur der Schuss verschickt, jedes Gerät rechnet selbst. `worldHash` zum Abgleich. Jede Änderung hier macht alte und neue Versionen online unverträglich. |
| `js/match.js` | Korken auf oder hinter der Torlinie kommen am Ende jedes Zugs zurück aufs Feld (`clearGoals`, dritte Rasenbahn, seitlich wie im Tor). Regeln als reine Zustandsmaschine, Zeit in Physik-Schritten (`tick`, 1/120 s). `flick` rundet auf ganze Zahlen = genau das, was verschickt wird. |
| Mindbreaker (`mind` in `match.js`) | Zweite Spielart für alle Modi (`settings.variant`, Umschalter auf der Startseite): Phase `plan` statt `aim`, beide merken Schüsse vor (`plan`), `commit` = fertig, dann `reveal`: alle Korken bekommen im selben Schritt ihr Tempo. `mind` 1 = ein Korken pro Runde, 5 = alle. An einem Gerät nacheinander verdeckt (`seq`). Der Bot plant mit `thinkPlan`; gute Bots rechnen mit dem naheliegenden Schuss des Gegners. |
| `js/online.js` | Online-Regeln (rein): Zugformat, `applyEntry`, `replay`. Verschickt werden nur Züge, beide Geräte rechnen selbst. **`PROTO` erhöhen, sobald sich Physik, Regeln oder Formationen ändern** (der Prüfwert-Test in `online.test.js` schlägt dann an), sonst spielen alte und neue Versionen gegeneinander und brechen ab. |
| `js/net.js` | Firebase (erst beim ersten Online-Klick geladen, `vendor/firebase/`). Knoten `capkick/rooms`, `capkick/plans` (verdeckte Mindbreaker-Pläne), `capkick/aim`. Auf localhost immer der Emulator. |
| `js/room.js` | Raum aus Sicht eines Geräts: Plätze, Anstoß durch den Gastgeber, Revanche, Ergebnis. `career.net` existiert genau so lange, wie ein Einsatz auf dem Tisch liegt. Abgerechnet wird nur, was der Server bestätigt hat (`pending`). |
| `js/netgame.js` | Hält die laufende Partie mit dem Protokoll im Gleichschritt. Eigene Züge sofort, bei Widerspruch neu nachspielen (`resync`). Die Zugzeit läuft nach echter Zeit und wird erst mit dem Zug festgeschrieben. |
| `firebase/database.rules.json` | Sicherheitsregeln für `capkick/`. **Wirksam wird nur die Kopie in `tomanderss/coop-number-sums/database.rules.json`** (ein Regelsatz je Firebase-Projekt) nach dem Veröffentlichen in der Firebase-Konsole. |
| `js/changes.js` | „Was ist neu“: erscheint einmal nach einem Update und komplett in den Einstellungen. **Bei jeder Version** `VERSION` in `js/config.js`, `package.json` und `sw.js` erhöhen und hier einen Eintrag ergänzen (Test). |
| `js/bot.js` | `brainFor(können 0..1)` stellt alles stufenlos ein: Zahl der Ideen, überblickte Korken, Streuung, Abwehr, Antwort des Gegners. Zufall und Charakter je Partie sind Absicht (nie zweimal gleich). `think` ist ein Generator und liefert nebenbei die bisher beste Idee; nach 4 s nimmt die App diese. |
| `js/league.js` | Ligen als reine Logik: Einsätze (`stakeOf`, BigInt, ohne Ende), Bot-Können je Liga (`skillOf`), nötige Tore (`goalsOf`: 2, ab Liga 11 drei, ab Liga 26 vier), zufällige Bot-Formation aus den vorhandenen (`drawForm`, auch nach jedem Tor neu, nie dieselbe zweimal hintereinander), Aufstieg (doppelter Einsatz der nächsten Liga + ab Liga 3 drei Siege in Folge oder 6 aus 10), eigene Leiter für Mindbreaker (`career.mind`, gemeinsamer Vorrat, Form zählt dort ab Liga 1), Vorschlag der passenden Liga (`suggest`), Kontostand. `enter` zieht den Einsatz beim Anstoß ab, `settle` rechnet genau einmal ab. Gespeichert unter `ck_career`; `career.open` ist die laufende Partie samt Spielstand (nach jedem Schuss und Zug gesichert), damit Schließen weder rettet noch bestraft. |
| `js/config.js` | Formationen, Teams, Regeln, Trikot-Kontrast (`kitsFor`). |
| `js/art.js` | Korken und Wappen als Pfade für Canvas und SVG. |
| `js/render.js` `js/audio.js` `js/i18n.js` `js/storage.js` `js/app.js` | Zeichnen, erzeugte Klänge, Texte (de/en), Einstellungen (`ck_`), Bildschirme und Eingabe. |

## Entscheidungen des Nutzers
- Zielgruppe Freunde, kostenlos, ohne Werbung. Keine Namen, Wappen oder Grafiken echter Vereine oder von Miniclip.
- Teams sind nur Optik, nie stärker. Alle Formationen frei. Zielhilfe nur kurzer Pfeil. Kein 2 gegen 2. Kein asynchroner Modus.
- Zeit pro Zug einstellbar, Standard 15 s. Sieg nach 1/2/3 Toren oder 3 Minuten, Standard 2 Tore.
- Bot und Mehrspieler sind getrennte Modi. Einsatz = **Kronkorken**, in Ligen mit steigendem Einsatz — auch gegen den Bot. Unterste Liga ohne Einsatz (Sieg = 1 Kronkorken), dann 5, danach eigene Staffelung ohne Ende (der Sprung 5 → 50 hat den Nutzer genervt). Kein tägliches Auffüllen. Kosmetik = **Münzen**.
- Aufstieg kostet etwas Ausdauer: genug Kronkorken plus Siegserie oder positive Siegquote, in den ersten Ligen noch nicht.
- Liegt ein Korken nach dem Zug im Tor, wird er sofort zurückgesetzt. Nötige Tore steigen mit der Liga. Der Bot stellt sich jedes Mal etwas anders auf.
- **Mindbreaker**: beide planen gleichzeitig, dann werden alle geplanten Korken zusammen geschossen. Standard ein Korken pro Runde, wahlweise alle; Planungszeit Standard 30 s, einstellbar.
- Der Bot wird von Liga zu Liga etwas stärker: ganz unten sehr leicht (will aber gewinnen), erst ab etwa Liga 50 richtig stark. Nie zweimal gleich.
- Online: Firebase-Projekt von Coop Number Games, gleicher Login, eigener Datenbereich `capkick/`. Raum mit sechsstelligem Code oder Link `?raum=`. Der Gast sieht das Feld gedreht (`renderer.flip`). Wer 60 s weg ist, verliert; wer nur nicht reagiert, verliert den Zug.

## Regeln
- Gemessen (je 60 Partien): Anfänger, die nur auf den Ball schießen (0,12 rad), gewinnen in Liga 1 bis 5 rund 80 bis 85 %; Gelegenheitsspieler (0,08) in Liga 10 rund 85 %, geübte (0,05) in Liga 15 rund 78 % und in Liga 20 rund 69 %; sehr gute mit Vorausdenken (0,015) in Liga 35 rund 61 % und in Liga 50 rund 18 %. Der Nutzer fand den ersten Stand unten zu stark — Liga 1 nie wieder härter machen.
- Alle Texte über `t()` in beiden Sprachen. Jede neue Datei in `ASSETS` von `sw.js`. Version in `package.json` und `sw.js` gleich halten (Test).
- Neue Formation oder geänderte Physik: Können-Abstände und Anstoßtore neu messen (`bot.test.js`).
- Arbeitsweise: PR gegen `main`, nach grünen Tests selbst mergen und veröffentlichen.
