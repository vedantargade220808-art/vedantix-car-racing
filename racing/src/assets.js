import { LoadingManager } from 'three';

const assetData = document.getElementById('game-assets');
const embeddedAssets = assetData ? JSON.parse(assetData.textContent) : {};

export function assetUrl(path) {
  return embeddedAssets[path] ?? `${import.meta.env.BASE_URL}${path}`;
}

export const puneMapUrl = assetUrl('assets/maps/pune-central.json');

// Keep logical URLs in the GLTF loader so it can resolve relative buffers and textures.
export const assetLoadingManager = new LoadingManager().setURLModifier(url =>
  url.startsWith('assets/') ? assetUrl(url) : url,
);
