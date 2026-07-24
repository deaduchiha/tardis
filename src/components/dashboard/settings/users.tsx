import type { Role } from '@/constants/permissions'
import type { IUser } from './user-form'
import { Pencil, UserPlus } from 'lucide-react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useRouteLoaderData } from 'react-router'
import { toast } from 'sonner'
import DeleteDialog from '@/components/delete-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { assignableRoles, getRoleLabel, isRole } from '@/constants/permissions'
import { apiClient } from '@/server/api/client'
import UserForm from './user-form'

function canManageUser(actorRole: Role | null, targetRole: string) {
  return isRole(targetRole) && assignableRoles(actorRole).includes(targetRole)
}

function Users() {
  const loaderData = useRouteLoaderData('dashboard') as {
    user?: { id?: number, role?: string }
  } | undefined
  const actorRole = isRole(loaderData?.user?.role) ? loaderData.user.role : null
  const actorId = loaderData?.user?.id
  const roles = assignableRoles(actorRole)

  const [dialogOpen, setDialogOpen] = useState(false)
  const [editUser, setEditUser] = useState<IUser | undefined>(undefined)

  const { data, refetch, isLoading } = useQuery(
    apiClient.user.listUsers.queryOptions(),
  )

  const deleteMutation = useMutation(
    apiClient.user.deleteUser.mutationOptions({
      onSuccess() {
        toast.success('کاربر با موفقیت حذف شد')
        refetch()
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در حذف کاربر')
      },
    }),
  )

  const users = data?.data ?? []

  return (
    <Dialog
      open={dialogOpen}
      onOpenChange={(open) => {
        setDialogOpen(open)
        if (!open)
          setEditUser(undefined)
      }}
    >
      <Card className="w-full text-right">
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div>
            <CardTitle>مدیریت کاربران</CardTitle>
            <p className="mt-1 text-xs text-muted-foreground">
              کاربران را ایجاد، ویرایش یا حذف کنید. فقط مدیر سیستم می‌تواند نقش مدیر سیستم را اختصاص دهد.
            </p>
          </div>

          <Button
            size="sm"
            disabled={roles.length === 0}
            onClick={() => {
              setEditUser(undefined)
              setDialogOpen(true)
            }}
          >
            <UserPlus className="size-4" />
            <span className="mr-1">افزودن کاربر</span>
          </Button>
        </CardHeader>

        <CardContent className="space-y-4">
          <DialogContent className="sm:max-w-lg">
            <UserForm
              key={editUser?.id ?? 'new'}
              user={editUser}
              roles={roles}
              onSuccess={() => {
                refetch()
                setDialogOpen(false)
                setEditUser(undefined)
              }}
            />
          </DialogContent>

          <div className="space-y-2">
            <h3 className="text-xs font-medium">کاربران سیستم</h3>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-right">نام</TableHead>
                  <TableHead className="text-right">نام کاربری</TableHead>
                  <TableHead className="text-right">شماره تماس</TableHead>
                  <TableHead className="text-right">نقش</TableHead>
                  <TableHead className="text-right">عملیات</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading
                  ? (
                      <TableRow>
                        <TableCell colSpan={5} className="h-16 text-center text-xs text-muted-foreground">
                          در حال بارگذاری…
                        </TableCell>
                      </TableRow>
                    )
                  : users.length
                    ? users.map((user) => {
                        const manageable = canManageUser(actorRole, user.role)
                        const isSelf = actorId != null && user.id === actorId
                        return (
                          <TableRow key={user.id}>
                            <TableCell className="text-xs">{user.name}</TableCell>
                            <TableCell className="text-xs">{user.username}</TableCell>
                            <TableCell className="text-xs">{user.phoneNumber}</TableCell>
                            <TableCell className="text-xs">{getRoleLabel(user.role)}</TableCell>
                            <TableCell className="text-xs">
                              {manageable
                                ? (
                                    <div className="flex items-center gap-2">
                                      <Button
                                        variant="outline"
                                        size="icon-sm"
                                        onClick={() => {
                                          setEditUser(user)
                                          setDialogOpen(true)
                                        }}
                                      >
                                        <Pencil className="size-4" />
                                      </Button>
                                      {!isSelf && (
                                        <DeleteDialog
                                          isPending={deleteMutation.isPending}
                                          title="حذف کاربر"
                                          description={() => (
                                            <span>
                                              آیا می‌خواهید کاربر
                                              {' '}
                                              <strong>{user.name}</strong>
                                              {' '}
                                              را حذف کنید؟
                                            </span>
                                          )}
                                          onConfirm={() => {
                                            deleteMutation.mutate({ id: user.id })
                                          }}
                                        />
                                      )}
                                    </div>
                                  )
                                : (
                                    <span className="text-muted-foreground">—</span>
                                  )}
                            </TableCell>
                          </TableRow>
                        )
                      })
                    : (
                        <TableRow>
                          <TableCell colSpan={5} className="h-16 text-center text-xs text-muted-foreground">
                            کاربری یافت نشد
                          </TableCell>
                        </TableRow>
                      )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </Dialog>
  )
}

export default Users
