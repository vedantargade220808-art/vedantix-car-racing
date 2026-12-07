# Vedantix Car Racing

A 3D driving game set in central Pune, with six cars, city missions, and a Python pipeline for road-data analysis and English voice generation.

[Play online](https://vedantix-car-racing.onrender.com/) · [Controls](#play) · [Analysis report](racing/analysis/pune-analysis.md)

## Data science and AI/ML

| Skill | How this project uses it |
| --- | --- |
| **Python and geospatial data processing** | Crop OpenStreetMap data to central Pune, project coordinates into metres, and discard duplicate or invalid road records. [Map extraction](racing/tools/extract_pune_map.py) · [Data preparation](racing/analysis/analyze_roads.py) |
| **Exploratory data analysis and feature engineering** | Use pandas and NumPy to profile **6,075 road parts** and measure length, straightness, and turn angles. [Analysis report](racing/analysis/pune-analysis.md) |
| **Unsupervised learning and model evaluation** | Compare scikit-learn K-means models across two to seven clusters. Keep parts from the same OSM way together during training, validation, and testing. Three clusters achieved **0.473 silhouette** on the held-out set. [Reproduce the analysis](racing/analysis/README.md) |
| **Neural text-to-speech and audio processing** | Run pretrained Kitten TTS 2 Nano with ONNX Runtime, normalize the audio levels, and export ten English dialogue clips. [Python voice generator](racing/tools/generate_dialogue.py) · [Regenerate the dialogue](racing/README.md#regenerate-the-english-voices) |

The road analysis runs as a separate Python project. The game uses the map data for play and the generated WAV clips for dialogue.

## Play

Open the site in a browser with WebGL and pick **Free Drive** for a practice run. The menu also includes Pune City Sprint, City Delivery, Interceptor Run, Pune Stories, and Midnight Relay. To play offline on a computer, select **Code → Download ZIP** on GitHub, extract the ZIP, and double-click the top-level [index.html](index.html).

| Action | Laptop | Phone or tablet |
| --- | --- | --- |
| Accelerate and brake | **W / ↑** and **S / ↓** | Hold **Gas** or **Brake** |
| Steer | **A / ←** and **D / →** | Hold **←** or **→**, including while holding Gas |
| Reverse | Stop, press **R**, then hold **W / ↑**. Press **R** at a stop to return to Drive. | Stop, tap **Reverse**, then hold **Gas**. Tap **Drive** at a stop to return to Drive. |
| Get out or get back in | **E** when stopped or standing near the car | Tap **Exit car** or **Enter car** |
| Walk or run | **WASD** or arrow keys to walk and **Shift** to run | **Forward**, **Back**, and the left and right buttons to walk. Hold **Run** to move faster. |
| Nitro and drift | **Shift** and **Space** while driving | Hold **Nitro** or **Drift** |
| Camera | Drag to look around and press **C** to change distance | Swipe the 3D view to look around and tap **Camera** to change distance |
| Pause or restart | **Esc** or **T** | Tap the pause button and choose **Restart Event** to restart |

The touch layout fits portrait and landscape screens. Use **Graphics** in the pause menu to choose **Auto**, **High**, or **Performance**. Auto adjusts the rendering quality when needed. Press **F** on a keyboard to show the frame rate.

## Edit and build

Use Node.js 22 or newer and pnpm 10 for web development. Use Python 3.12 or newer to rebuild the offline HTML or run the analysis. Run these commands from the repository root to start the development server.

```sh
pnpm --dir racing install --frozen-lockfile
pnpm --dir racing dev
```

Open the local game at [127.0.0.1:5190](http://127.0.0.1:5190/).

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

To build and preview the same files the website hosts, run these commands and open [127.0.0.1:4190](http://127.0.0.1:4190/).

```sh
pnpm --dir racing build
pnpm --dir racing preview
```

GitHub Actions checks the generated HTML and reproduces the analysis report on pushes and pull requests. [Checks workflow](.github/workflows/checks.yml)

## Publish the website

Push the project files to the `main` branch on GitHub. In Render, choose **New → Static Site**, select **Public Git Repository**, and enter the GitHub repository URL. Use the following settings. [Render Static Sites](https://render.com/docs/static-sites)

| Setting | Value |
| --- | --- |
| Branch | `main` |
| Root Directory | `racing` |
| Build Command | `npx --yes pnpm@10.34.9 install --frozen-lockfile && npx --yes pnpm@10.34.9 build` |
| Publish Directory | `dist` |
| Environment variable | `SKIP_INSTALL_DEPS=true` |

Select **Deploy Static Site** and open the public URL once the build succeeds. After pushing an update to a repository connected by public URL, use **Manual Deploy → Deploy latest commit** in Render.

## Credits

- Central Pune map © OpenStreetMap contributors, distributed under ODbL 1.0. Download the processed database from **Map Data** on the start screen or get [pune-central.json](racing/public/assets/maps/pune-central.json). [OpenStreetMap copyright and license](https://www.openstreetmap.org/copyright)
- The Lamborghini Urus model by Steven Grey is licensed under CC BY-NC 4.0 for noncommercial use. The Bugatti Chiron model by ALIEEEN and its modifications are credited under CC BY 4.0. [Urus credits](racing/public/assets/vehicles/lamborghini-urus/CREDITS.txt) · [Chiron credits](racing/public/assets/vehicles/bugatti-chiron/CREDITS.txt)
- The character models and animations use Microsoft Rocketbox and Rohit Biradar's GLB conversions under MIT. [Character credits and license](racing/public/assets/people/CREDITS.txt)
- English dialogue was generated with the pretrained Kitten TTS 2 Nano model. [Voice credits](racing/public/assets/audio/dialogue/CREDITS.txt)

The standalone HTML includes third-party notices in its source. For more details, see the [game documentation](racing/README.md).
