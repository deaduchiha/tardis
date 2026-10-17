import { LogOut } from 'lucide-react';
import { useNavigate } from 'react-router';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { SidebarMenuButton } from '@/components/ui/sidebar';
import { removeAuthToken } from '@/lib/auth';
import { resetAuthSessionCache } from '@/query-client';
import { Button } from '../ui/button';

function Logout() {
  const navigate = useNavigate();

  return (
    <Dialog>
      <DialogTrigger asChild>
        <SidebarMenuButton
          tooltip="خروج"
          className="text-destructive hover:bg-destructive/10 hover:text-destructive data-[active=true]:bg-destructive/10"
        >
          <LogOut />
          <span>خروج</span>
        </SidebarMenuButton>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>خروج از حساب کاربری</DialogTitle>
          <DialogDescription>
            آیا مطمئن هستید که می‌خواهید از حساب کاربری خود خارج شوید؟
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            variant="destructive"
            onClick={() => {
              removeAuthToken();
              resetAuthSessionCache();
              navigate('/login');
            }}
          >
            خروج از حساب کاربری
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default Logout;
