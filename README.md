# Kottaíró

Magyar nyelvű, böngészőben futó kottaszerkesztő. Érintőképernyőn és számítógépen is használható.

## Indítás

Nincs szükség telepítésre vagy fordításra: nyisd meg az `index.html` fájlt egy böngészőben. Helyi szerverrel is futtatható:

```
python3 -m http.server 8000
```

Ezután nyisd meg a <http://localhost:8000> címet.

## Mit tud?

- Hangok beírása a vonalrendszerre koppintva, a képernyő-zongorával vagy a C–H billentyűkkel
- Pontozás, triola, szünet, akkord, átkötés, kötőív, ismétlőjel, hangerő, artikuláció, dalszöveg, akkordjel
- Ütem- és hangnemváltás darab közben
- Violin-, basszus- és altkulcs, zongora, ének + zongora
- Lejátszás, visszavonás, automatikus mentés a böngészőben
- Mentés PNG, PDF, SVG, MusicXML + MIDI (ZIP) és szerkeszthető JSON formátumban

## Felépítés

| Fájl | Feladata |
| --- | --- |
| `index.html` | Oldalszerkezet és stílusok |
| `app.js` | Felület: eszköztár, koppintás, billentyűk, lejátszás, mentés |
| `kotta.js` | Kottamotor: adatmodell, ütemekre osztás, rajzolás, exportok |
| `vexflow.js` | VexFlow 4.2.5 kottarajzoló könyvtár (MIT licenc, lásd `vexflow-LICENSE.txt`) |

A `kotta.js` nem függ a felület kódjától, így telefonos vagy tabletes alkalmazásba is átvihető.

## Ami még hiányzik

- Több önálló szólam egy vonalrendszeren
- 1. és 2. befejezés (volta)
- MusicXML-fájl megnyitása
