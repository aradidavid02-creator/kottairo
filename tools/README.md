A `felismero.js` ebből a mappából készül: a Spotify Basic Pitch modelljét és a hozzá szükséges TensorFlow.js részeket fogja egy fájlba.

```
npm i @spotify/basic-pitch@1.0.1 esbuild
npx esbuild entry.js --bundle --minify --format=iife --global-name=Felismero --loader:.bin=binary --alias:@tensorflow/tfjs=./tf.js --alias:@tonejs/midi=./stub.js --outfile=../felismero.js
```
