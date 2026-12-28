'use client'

import { Menu, Settings } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useRouter } from 'next/navigation'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'
import { SignedIn, SignedOut, SignInButton, SignUpButton, UserButton } from '@clerk/nextjs'
import { NotificationBell } from '@/components/navigation/notification-bell'
import { ConveyanceOtpAlertModal } from '@/components/conveyance/conveyance-otp-alert-modal'

interface HeaderProps {
  onMenuClick: () => void
}

export function Header({ onMenuClick }: HeaderProps) {
  const router = useRouter()
  const pathname = usePathname() || ''
  const isVisits = pathname.startsWith('/visits') || pathname.startsWith('/visit-team')
  const isBuilder = pathname.includes('/crm/boq/builder')

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' })
    router.push('/login')
  }

  const headerClasses = cn(
    'sticky top-0 z-40 flex h-16 items-center justify-between px-6',
    isVisits
      ? 'border-b border-sidebar-border bg-sidebar text-sidebar-foreground'
      : 'border-b border-border bg-background'
  )
  const iconButtonClass = isVisits
    ? 'text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
    : ''

  return (
    <header className={headerClasses}>
      {/** Hide menu trigger on BOQ builder pages so user stays focused */}
      {!isBuilder && (
        <Button
          variant="ghost"
          size="icon"
          onClick={onMenuClick}
          className={iconButtonClass}
        >
          <Menu className="w-5 h-5" />
        </Button>
      )}

      {/* push right‑hand controls to edge */}
      {(isVisits || isBuilder) && <div className="flex-1" />}

      <div className="flex items-center gap-4 ml-auto">
        <SignedOut>
          <SignInButton forceRedirectUrl="/onboarding">
            <Button variant="ghost" className="text-sm">Sign In</Button>
          </SignInButton>
          <SignUpButton forceRedirectUrl="/onboarding">
            <Button className="bg-[#6c47ff] hover:bg-[#5936d9] text-white text-sm">Sign Up</Button>
          </SignUpButton>
        </SignedOut>

        <SignedIn>
          <ConveyanceOtpAlertModal />
          <NotificationBell />
          <UserButton />

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className={iconButtonClass}>
                <Settings className="w-5 h-5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem>Profile</DropdownMenuItem>
              <DropdownMenuItem>Settings</DropdownMenuItem>
              <DropdownMenuItem onClick={handleLogout} className="text-red-600">
                Logout
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </SignedIn>
      </div>
    </header>
  )
}
