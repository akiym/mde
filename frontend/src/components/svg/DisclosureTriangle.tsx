interface DisclosureTriangleProps {
  expanded: boolean
  className?: string
}

export const DisclosureTriangle = ({ expanded, className }: DisclosureTriangleProps) => (
  <svg
    viewBox="0 0 10 10"
    fill="currentColor"
    className={className}
    style={{ transform: expanded ? 'rotate(90deg)' : undefined }}
  >
    <path d="M3 1.5 L8 5 L3 8.5Z" />
  </svg>
)
