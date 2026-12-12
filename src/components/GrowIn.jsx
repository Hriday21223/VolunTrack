import useGrowIn from '@/hooks/useGrowIn.js'

/** A wrapper that grows from the spot just tapped when it appears (#1390), for dialogs drawn inline. */
export default function GrowIn({ as: Tag = 'div', children, ...rest }) {
  const ref = useGrowIn()
  return <Tag ref={ref} {...rest}>{children}</Tag>
}
