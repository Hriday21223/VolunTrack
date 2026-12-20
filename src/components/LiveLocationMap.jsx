import { useEffect } from 'react'
import { MapContainer, CircleMarker, Tooltip, useMap } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import MapTiles from '@/components/MapTiles.jsx'

// A small map of live points (#1629): [{ key, label, lat, lng }]. Points
// without a position are left off. Fits the view to the points it has.
function FitTo({ points }) {
  const map = useMap()
  const sig = points.map((p) => `${p.lat},${p.lng}`).join('|')
  useEffect(() => {
    if (points.length === 1) map.setView([points[0].lat, points[0].lng], 17)
    else if (points.length > 1) map.fitBounds(points.map((p) => [p.lat, p.lng]), { padding: [30, 30], maxZoom: 18 })
    // Only when the set of positions changes.
  }, [sig]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

export default function LiveLocationMap({ points, height = 260 }) {
  const shown = (points || []).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng))
  if (shown.length === 0) return null
  return (
    <div className="relative isolate z-0 rounded-xl overflow-hidden border border-earth-200 dark:border-white/10" style={{ height }}>
      <MapContainer center={[shown[0].lat, shown[0].lng]} zoom={17} style={{ height: '100%', width: '100%' }}>
        <MapTiles />
        <FitTo points={shown} />
        {shown.map((p) => (
          <CircleMarker key={p.key} center={[p.lat, p.lng]} radius={9} pathOptions={{ color: '#fff', weight: 2, fillColor: '#16a34a', fillOpacity: 1 }}>
            <Tooltip permanent direction="top" offset={[0, -8]}>{p.label}</Tooltip>
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  )
}
