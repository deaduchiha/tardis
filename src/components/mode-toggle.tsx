import { RiMoonLine, RiSunLine } from '@remixicon/react'
import { useTransition } from 'react'
import { useTheme } from '@/components/theme-provider'
import { Button } from '@/components/ui/button'

const THEME_ORDER = ['light', 'dark', 'system'] as const
type Theme = (typeof THEME_ORDER)[number]

function nextTheme(current: Theme): Theme {
  const i = THEME_ORDER.indexOf(current)
  return THEME_ORDER[(i + 1) % THEME_ORDER.length]
}

export function ModeToggle() {
  const { theme, setTheme } = useTheme()
  const [isPending, startTransition] = useTransition()

  const handleToggle = () => {
    startTransition(() => {
      setTheme(nextTheme(theme as Theme))
    })
  }

  return (
    <Button
      variant="outline"
      size="icon"
      onClick={handleToggle}
      disabled={isPending}
      aria-label={`Theme: ${theme}. Click to switch.`}
    >
      <RiSunLine className="h-[1.2rem] w-[1.2rem] scale-100 rotate-0 transition-all dark:scale-0 dark:-rotate-90" />
      <RiMoonLine className="absolute h-[1.2rem] w-[1.2rem] scale-0 rotate-90 transition-all dark:scale-100 dark:rotate-0" />
      <span className="sr-only">
        Toggle theme (current:
        {theme}
        )
      </span>
    </Button>
  )
}
