import { RiLogoutBoxLine } from '@remixicon/react'
import { useNavigate } from 'react-router'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { removeAuthToken } from '@/lib/auth'
import { resetAuthSessionCache } from '@/query-client'
import { Button } from '../ui/button'

function Logout() {
  const navigate = useNavigate()

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          variant="destructive"
          className="text-xs w-full"
        >
          <RiLogoutBoxLine />
          <span>خروج از حساب کاربری</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>خروج از حساب کاربری</DialogTitle>
          <DialogDescription>
            آیا مطمئن هستید که می خواهید از حساب کاربری خود خارج شوید؟
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            variant="destructive"
            onClick={() => {
              removeAuthToken()
              resetAuthSessionCache()
              navigate('/login')
            }}
          >
            خروج از حساب کاربری
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

  )
}

export default Logout
