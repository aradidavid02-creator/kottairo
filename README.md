# Kottaíró

Magyar nyelvű, böngészőben futó kottaszerkesztő. Érintőképernyőn és számítógépen is használható.

## Indítás

**Számítógépen:** töltsd le a repót, és nyisd meg az `index.html` fájlt egy böngészőben. Telepíteni nem kell semmit.

**iPhone-on és iPaden:** a letöltött fájlból nem indul el, mert az iOS a helyi HTML-fájlokat csak előnézetben mutatja. Webcímről kell megnyitni:

1. A repó **Settings → Pages** oldalán a **Branch** legyen `main`, a mappa `/ (root)`, majd **Save**. (Ingyenes GitHub-fiókkal ehhez a repónak nyilvánosnak kell lennie.)
2. Nyisd meg a kapott címet a telefonon, Safariban.
3. **Megosztás → Főképernyőhöz adás.** Innentől saját ikonról, teljes képernyőn és internet nélkül is fut.

**Androidon** ugyanígy, Chrome-ban: **menü → Hozzáadás a kezdőképernyőhöz**.

## Mit tud?

- Hangok beírása a vonalrendszerre koppintva, a képernyő-zongorával vagy a C–H billentyűkkel
- Nyolcadok és rövidebb hangok közös gerendával vagy külön zászlóval
- Pontozás, triola, szünet, akkord, átkötés, kötőív, ismétlőjel, hangerő, artikuláció, dalszöveg, akkordjel
- Ütem- és hangnemváltás darab közben
- Violin-, basszus- és altkulcs, zongora, ének + zongora
- Teljes képernyős nézet a kész kottához
- Lejátszás, visszavonás, automatikus mentés a böngészőben
- Mentés PNG, PDF, SVG, MusicXML + MIDI (ZIP) és szerkeszthető JSON formátumban

## Felépítés

| Fájl | Feladata |
| --- | --- |
| `index.html` | Oldalszerkezet és stílusok |
| `app.js` | Felület: eszköztár, koppintás, billentyűk, lejátszás, mentés |
| `kotta.js` | Kottamotor: adatmodell, ütemekre osztás, rajzolás, exportok |
| `sw.js`, `manifest.json`, `icon-*.png` | Telepíthetőség és internet nélküli működés |
| `vexflow.js` | VexFlow 4.2.5 kottarajzoló könyvtár (MIT licenc, lásd `vexflow-LICENSE.txt`) |

A `kotta.js` nem függ a felület kódjától, így telefonos vagy tabletes alkalmazásba is átvihető.

## Ami még hiányzik

- Több önálló szólam egy vonalrendszeren
- 1. és 2. befejezés (volta)
- MusicXML-fájl megnyitása
