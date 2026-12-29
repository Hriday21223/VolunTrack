import { cn } from '@/utils/cn.js'

/** Card surface used everywhere. On phones every padded card is 16 px inside (#1822, src/index.css). */
export default function Card({ as: Tag = 'div', className, padded = true, children, ...rest }) {
  return (
    <Tag
      className={cn('card', padded && 'p-5', className)}
      {...rest}
    >
      {children}
    </Tag>
  )
}
