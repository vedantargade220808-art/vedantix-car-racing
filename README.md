# Vedantix Car Racing

A 3D driving game set in central Pune, with a Python pipeline for road-data analysis and English voice generation. [Play online](https://vedantix-car-racing.onrender.com/) · [Controls](#play) · [See the analysis report](racing/analysis/pune-analysis.md)

## Data science and AI/ML

| Skill | How this project uses it |
| --- | --- |
| **Python and geospatial data processing** | Crop OpenStreetMap data to central Pune, project coordinates into metres, and discard duplicate or invalid road records. [Map extraction](racing/tools/extract_pune_map.py) · [Data preparation](racing/analysis/analyze_roads.py) |
| **Exploratory data analysis and feature engineering** | Use pandas and NumPy to profile **6,075 road parts** and measure length, straightness, and turn angles. [Analysis report](racing/analysis/pune-analysis.md) |
| **Unsupervised learning and model evaluation** | Compare scikit-learn K-means models across two to seven clusters. Keep parts from the same OSM way together during training, validation, and testing. Three clusters achieved **0.473 silhouette** on the held-out set. [Reproduce the analysis](racing/analysis/README.md) |
| **Neural text-to-speech and audio processing** | Run pretrained Kitten TTS 2 Nano with ONNX Runtime, normalize the audio levels, and export ten English dialogue clips. [Python voice generator](racing/tools/generate_dialogue.py) · [Regenerate the dialogue](racing/README.md#regenerate-the-english-voices) |

The road analysis runs as a separate Python project. The game uses the map data for play and the generated WAV clips for dialogue.

## Play

On GitHub, select **Code → Download ZIP** and extract it. Double-click the root [index.html](index.html) to play offline in a desktop browser with WebGL and a keyboard. Pick **Free Drive** to explore, or choose a sprint, delivery, pursuit, or story mission from the menu.

| Control | Action |
| --- | --- |
| WASD or arrow keys | Drive or walk |
| E | Enter or exit a car when stopped |
| Shift | Boost or run |
| Space | Drift |
| R | Shift into reverse when stopped |
| Mouse drag or C | Rotate the camera or change its distance |
| Esc or T | Pause or restart |

## Edit and build

Use Python 3.12 or newer, Node.js 22 or newer, and pnpm 10. Run these commands from the repository root to start the development server.

```sh
pnpm --dir racing install --frozen-lockfile
pnpm --dir racing dev --port 5191
```

Open the local game at [127.0.0.1:5191](http://127.0.0.1:5191/).

| To change | Start here |
| --- | --- |
| Driving controls and modes | [Game entry point](racing/src/main.js) |
| English dialogue and playback | [Dialogue lines](racing/src/audio/dialogue.tsv) · [Audio code](racing/src/audio/) |
| Map analysis and clustering | [Python analysis](racing/analysis/analyze_roads.py) |
| Offline HTML packaging | [Python build script](racing/tools/build_standalone.py) |

After changing the game source, rebuild the offline HTML. Use `--check` to verify that its contents match the source.

```sh
python3 racing/tools/build_standalone.py
python3 racing/tools/build_standalone.py --check
```

GitHub Actions checks the generated HTML and reproduces the analysis report on pushes and pull requests. [Checks workflow](.github/workflows/checks.yml)

## Publish on Render

Render serves the same self-contained `index.html` that you can open offline. The initial download includes the game, car models, map, and audio. Rebuild the HTML after changing the game and push the updated files to `main` on GitHub.

Use these settings for the Render Static Site. [Render Static Sites](https://render.com/docs/static-sites)

| Setting | Value |
| --- | --- |
| Branch | `main` |
| Root Directory | Leave blank to use the repository root |
| Build Command | `mkdir -p dist && cp index.html dist/index.html` |
| Publish Directory | `dist` |
| Environment variable | `SKIP_INSTALL_DEPS=true` |

After an update, use **Manual Deploy → Deploy latest commit** in Render.

## Credits

- Central Pune map © OpenStreetMap contributors, distributed under ODbL 1.0. Download the processed database from **Map Data** on the start screen or get [pune-central.json](racing/public/assets/maps/pune-central.json). [OpenStreetMap copyright and license](https://www.openstreetmap.org/copyright)
- The Lamborghini Urus model by Steven Grey is licensed under CC BY-NC 4.0 for noncommercial use. The Bugatti Chiron model by ALIEEEN and its modifications are credited under CC BY 4.0. [Urus credits](racing/public/assets/vehicles/lamborghini-urus/CREDITS.txt) · [Chiron credits](racing/public/assets/vehicles/bugatti-chiron/CREDITS.txt)
- The character models and animations use Microsoft Rocketbox and Rohit Biradar's GLB conversions under MIT. [Character credits and license](racing/public/assets/people/CREDITS.txt)
- English dialogue was generated with the pretrained Kitten TTS 2 Nano model. [Voice credits](racing/public/assets/audio/dialogue/CREDITS.txt)

The standalone HTML includes third-party notices in its source. For more details, see the [game documentation](racing/README.md).
