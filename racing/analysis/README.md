# Pune road geometry analysis

This Python project analyzes the OpenStreetMap data shipped with Vedantix Car Racing. It reads the same map as the game and writes a separate [analysis report](pune-analysis.md).

## Run the analysis

Use Python 3.12 or newer. From the repository root, create a virtual environment and install the pinned dependencies.

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r racing/analysis/requirements.txt
python racing/analysis/analyze_roads.py
```

Use `--output path/to/report.md` to write the report somewhere else. The report records the map hash used for the run.

## Method

- **Data preparation and exploration** with pandas. Drop unusable or duplicate road parts, count road classes and summarize the game map.
- **Geospatial feature engineering** with NumPy. Measure each polyline's length in metres. Divide the end-to-end distance by the polyline length to obtain straightness. Compute the mean absolute change in direction between adjacent steps, using zero for single-step roads.
- **Unsupervised machine learning** with scikit-learn. Log-transform length and mean turn angle, fit `StandardScaler` on training data, and compare K-means models with two to seven clusters on validation data.
- **Evaluation and interpretation** with an OSM-way-grouped split. A road clipped into multiple parts stays in one partition. Select the cluster count by validation silhouette, evaluate the selected model on held-out ways, and profile the clusters in the original feature units.

Map data © OpenStreetMap contributors under ODbL 1.0. [OpenStreetMap copyright and license](https://www.openstreetmap.org/copyright)
