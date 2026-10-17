import type { ReactNode } from 'react';
import { Children, isValidElement } from 'react';

/** Keep existing composed links/triggers working during the Base UI migration. */
export interface LegacyRenderProps {
  asChild?: boolean;
}
export function withLegacyRender<P extends LegacyRenderProps & { children?: ReactNode }>(props: P) {
  const { asChild, children, ...rest } = props;
  if (!asChild) return { ...rest, children };
  const child = Children.only(children);
  if (!isValidElement<{ children?: ReactNode; to?: unknown; href?: string }>(child))
    throw new Error('asChild requires one React element');
  return {
    ...rest,
    ...(child.type === 'a' || child.props.to != null || child.props.href
      ? { nativeButton: false }
      : {}),
    render: child,
    children: child.props.children,
  };
}
