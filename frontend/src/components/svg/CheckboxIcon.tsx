interface CheckboxIconProps {
  className?: string
}

export const CheckboxIcon = ({ className }: CheckboxIconProps) => (
  <svg
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    className={className}
  >
    <rect x="2" y="2" width="12" height="12" rx="2" />
    <path d="M5 8l2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)
