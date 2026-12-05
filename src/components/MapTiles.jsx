import { useEffect, useState } from 'react'
import { TileLayer, useMap } from 'react-leaflet'
import 'maplibre-gl/dist/maplibre-gl.css'

// The map underneath every Leaflet map (#1154). OpenFreeMap serves free
// vector maps with no key and no usage cap; openstreetmap.org's own tile
// servers ask apps with real traffic not to use them. Drawing vector maps
// needs WebGL, so if a browser can't (rare, old or locked-down devices), or
// the library fails to load, it falls back to the old picture tiles.
export const OPENFREEMAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty'
const ATTRIBUTION = '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors'

function webglWorks() {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}

export default function MapTiles() {
  const map = useMap()
  const [fallback, setFallback] = useState(() => typeof document === 'undefined' || !webglWorks())

  useEffect(() => {
    if (fallback) return undefined
    let layer = null
    let cancelled = false
    import('@maplibre/maplibre-gl-leaflet')
      .then((mod) => {
        if (cancelled) return
        const make = mod.maplibreGL || mod.default
        layer = make({ style: OPENFREEMAP_STYLE, attribution: ATTRIBUTION, interactive: false })
        layer.addTo(map)
        const gl = layer.getMaplibreMap?.()
        // Only a style that never loads switches over; a missing tile later
        // just leaves a gap, as with any map.
        let styled = false
        gl?.once?.('style.load', () => { styled = true })
        gl?.on?.('error', () => { if (!styled && !cancelled) setFallback(true) })
      })
      .catch(() => { if (!cancelled) setFallback(true) })
    return () => {
      cancelled = true
      if (layer) map.removeLayer(layer)
    }
  }, [map, fallback])

  if (!fallback) return null
  return (
    <TileLayer
      attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
    />
  )
}
