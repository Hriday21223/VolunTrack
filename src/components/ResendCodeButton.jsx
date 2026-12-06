import { tr } from '@/lib/i18n'
import { formatWait } from '@/lib/resendWait'
import useResendWait from '@/hooks/useResendWait'

// "Didn't get it? Send a new code" with a 3-minute wait after each send, used
// everywhere a code is emailed so nobody is stuck when an email doesn't come.
export default function ResendCodeButton({ sentAt, onClick, busy = false, disabled = false, className = 'btn-ghost w-full text-sm', hint = true }) {
  const left = useResendWait(sentAt)
  return (
    <div className="space-y-1 text-center">
      {hint && (
        <p className="text-xs text-earth-500 dark:text-earth-400">
          {tr("Didn't get the email? Check your spam folder.")}
        </p>
      )}
      <button type="button" className={className} onClick={onClick} disabled={busy || disabled || left > 0}>
        {left > 0 ? tr('Send a new code in {time}', { time: formatWait(left) }) : tr('Send a new code')}
      </button>
    </div>
  )
}
