# Vedantix Car Racing

Vedantix Car Racing is a 3D browser game set in Pune. **Pune Stories** has four missions covering your first garage run, a parts drop-off on foot, a timed delivery, and a police driving drill. The game saves your story progress in the browser. Free Drive, Sprint, City Delivery, and Interceptor Run are available as separate modes. In **Midnight Relay**, tag three rivals after dark, collect a parcel, and reach the handoff while the police pursue you.

## Play

Open the hosted game on a phone, tablet, or computer. To play offline, open `index.html` from the project’s top-level folder in a desktop browser. Touch controls, setup, and build instructions are in the [project README](../README.md#play).

## Controls

- **WASD / Arrow keys** to drive or walk.
- **E** to exit a stopped car or get back in when nearby.
- **Q** to draw or put away the fictional Pulse sidearm while on foot. **Drag the mouse** or use the **Arrow keys** to aim, **Click** or press **Space** to fire, and press **R** to recharge.
- **Shift** to use nitro in the car or run on foot. **Space** to drift. **R** to select reverse when stopped.
- **Drag the mouse** to orbit the camera. Press **C** to change the camera distance, **Esc** to pause, **T** to restart the current event or mission, and **F** to show the frame rate.
- The game starts on **Auto** graphics. In the pause menu, choose **High** for the full effects or **Performance** for lower rendering cost.
- Dialogue appears in English. Turn **Audio** on to hear the included voice clips. The volume of the engine and other effects lowers during dialogue.
- If the police catch you, a 3D holding-cell scene plays. Your car is nearby when you’re released, and you can retry your current story mission.

## Cars and sound

- **Lamborghini Urus** uses a third-party 3D model, a twin-turbo V8 profile, and an eight-speed automatic.
- **Bugatti Chiron** uses a CC BY 4.0 model, a quad-turbo W16 profile, and a seven-speed automatic.
- Comet, Silver GT, Mesa XL, and Volt S are original cars with distinct engine layouts, RPM ranges, and synthesized sounds.

The cars use arcade handling informed by published specifications. The Urus has 650 CV, a top speed of 305 km/h, and a 0–100 km/h time of 3.6 seconds. The Chiron has 1,500 PS, an electronically limited top speed of 420 km/h, and a 0–100 km/h time of 2.4 seconds. [Lamborghini specifications](https://www.lamborghini.com/en-en/history/urus) · [Bugatti Newsroom](https://newsroom.bugatti.com/en/press-releases/bugatti-chiron-the-importance-of-the-chiron-in-the-automotive-world)

Web Audio generates the engine, turbo, gear changes, road noise, and impact sounds.

## Regenerate the English voices

The checked-in WAV clips are ready to use offline. To change the dialogue, edit [dialogue.tsv](src/audio/dialogue.tsv) and render it with Python 3.12 or newer in a virtual environment. Download `kitten_tts_2_nano_en_int4.onnx`, `voices_en.npz`, `vocab.json`, and `g2p/cmu_misaki_us.json` into a local model directory, keeping the `g2p` subfolder. [Kitten TTS model files](https://huggingface.co/KittenML/kitten-tts-2-nano/tree/0843ae614780b04e4260c91b601e374c4b81250d)

From `racing/` with your Python environment active, run the following commands with the directory where you placed the model files.

```sh
python -m pip install -r tools/requirements-voice.txt
python tools/generate_dialogue.py --model-dir /path/to/models
python tools/build_standalone.py
```

The model performs inference on your machine. The HTML includes the generated clips, while the model weights stay in your model directory.

## City and collisions

The city uses OpenStreetMap roads and selected building footprints. The game checks the car’s path against buildings between frames so a car moving at speed still hits the building. The north-up minimap shows roads, buildings, the route, and the player’s direction. The street scene includes pedestrians, traffic that slows for other cars, wet-road reflections, trees, a bus stop, and streetlights. Collisions slow the car and play an impact sound.

## Asset credits and licenses

- The Pune map uses data © OpenStreetMap contributors. [OpenStreetMap attribution](https://www.openstreetmap.org/copyright) · [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)
- The Lamborghini Urus model is by Steven Grey (iSteven), with reuse limited to non-commercial purposes. [Model credit](public/assets/vehicles/lamborghini-urus/CREDITS.txt) · [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/)
- The Chiron model is “Free Bugatti Chiron” by ALIEEEN, modified by freaxnx01 for the Rhy Hyper project and fitted and repainted for this game. [Model credit and changes](public/assets/vehicles/bugatti-chiron/CREDITS.txt) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Character meshes and animation use the Microsoft Rocketbox Avatar Library and Avatar Studio GLB conversions under MIT. [Character credits](public/assets/people/CREDITS.txt)
- Vehicle sound, police sequence, and the other cars are original project content.

Commercial distribution with the Urus model requires separate permission from its creator.
