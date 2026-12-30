import { MapContainer, Marker } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import MapTiles from '@/components/MapTiles.jsx'
import { tr } from '@/lib/i18n.js'

// A small map of where one event is (#1839, switch `event_map`). The same
// keyless OpenFreeMap tiles as the Opportunities map; it shows the event's own
// pin only, never anyone's position. Loaded lazily by EventMapToggle.
const pin = L.divIcon({ className: 'vt-pin', html: '<div class="vt-pin-body">•</div>', iconSize: [30, 40], iconAnchor: [15, 40] })

export default function EventLocationMap({ lat, lng, title }) {
  return (
    <div className="h-48 w-full rounded-xl overflow-hidden border border-white/10" role="region" aria-label={tr('Map of {place}', { place: title })}>
      <MapContainer center={[lat, lng]} zoom={15} scrollWheelZoom={false} className="w-full h-full z-0">
        <MapTiles />
        <Marker position={[lat, lng]} icon={pin} title={title} />
      </MapContainer>
    </div>
  )
}
