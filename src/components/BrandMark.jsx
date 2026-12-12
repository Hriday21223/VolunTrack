// Our logo in a white circle, for the small one-time-link pages (#1376).
export default function BrandMark() {
  return (
    <span className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-white shadow">
      <img src={`${import.meta.env.BASE_URL}logo-icon.webp`} alt="VolunTrack" className="h-11 w-11 object-contain" />
    </span>
  )
}
