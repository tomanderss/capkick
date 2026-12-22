// changes.js — „Was ist neu“, neueste Version zuerst. Jede Version, die Spieler bemerken, bekommt hier einen Eintrag
// (Test: der oberste gehört zu VERSION). Kurz und aus Sicht der Spieler, in allen Sprachen.
export const CHANGES = [
  { v: '0.5.1', de: ['„Eigentor!“ steht wieder ganz und mittig auf dem Bildschirm'], en: ['“Own goal!” is centred and fits the screen again'] },
  { v: '0.5.0', de: ['Online gegen Freunde: Raum öffnen, Link oder Code schicken, auch mit Einsatz, Mindbreaker und Revanche', 'Mindbreaker hat eigene Ligen mit eigenem Aufstieg', 'Der Bot wählt jedes Mal zufällig eine der sechs Formationen', 'Versionsnummer, Update-Suche und dieser Verlauf in den Einstellungen'],
    en: ['Play friends online: open a room, send the link or code, with stakes, Mindbreaker and rematches', 'Mindbreaker has its own leagues and promotions', 'The bot picks one of the six formations at random every time', 'Version number, update check and this history in the settings'] },
  { v: '0.4.0', de: ['Neue Spielart Mindbreaker: Beide planen gleichzeitig, dann schießen alle geplanten Korken zusammen', 'Ein Korken pro Runde oder alle, Planungszeit einstellbar'],
    en: ['New game type Mindbreaker: both sides plan at once, then all planned caps shoot together', 'One cap per round or all of them, with adjustable planning time'] },
  { v: '0.3.0', de: ['Der Bot ist in den unteren Ligen viel leichter', 'Korken im Tor kommen sofort zurück aufs Feld', 'Höhere Ligen brauchen mehr Tore: erst 2, dann 3, später 4'],
    en: ['The bot is much easier in the lower leagues', 'Caps inside a goal go straight back onto the pitch', 'Higher leagues need more goals: first 2, then 3, later 4'] },
  { v: '0.2.0', de: ['Ligen gegen den Bot mit Kronkorken als Einsatz, ohne Obergrenze'], en: ['Bot leagues with bottle caps at stake, with no upper limit'] },
  { v: '0.1.0', de: ['Capkick ist da: gegen den Bot oder zu zweit an einem Gerät'], en: ['Capkick is here: against the bot or two players on one device'] },
];
const num = (v) => { const p = String(v).split('.').map(Number); return p[0] * 1e6 + p[1] * 1e3 + p[2]; };
// Alles, was seit der zuletzt gesehenen Version dazukam. Unbekannt = nur der neueste Eintrag.
export const since = (seen) => (/^\d+\.\d+\.\d+$/.test(seen || '') ? CHANGES.filter((c) => num(c.v) > num(seen)) : CHANGES.slice(0, 1));
